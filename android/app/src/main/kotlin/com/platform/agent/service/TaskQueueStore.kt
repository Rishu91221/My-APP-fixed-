package com.platform.agent.service

import android.content.Context
import com.platform.agent.core.ConfigStore
import com.platform.agent.core.CryptoLayer
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Logx
import com.platform.agent.core.SecureStore
import com.platform.agent.crypto.KeyDerivation
import com.platform.agent.crypto.SecureRandomSource
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.nio.charset.StandardCharsets

object TaskQueueStore {
    private const val QUEUE_FILE = "offline_results_queue.enc"
    private const val QUEUE_ROOT_KEY_NAME = "offline_queue_root_key_v2"
    private const val MAX_QUEUE_ITEMS = 250
    private const val SEQ_KEY = "_seq"

    /** Items handed to the poller, with the highest sequence number they contain. */
    data class Snapshot(val items: JSONArray, val lastSeq: Long)

    /**
     * Enqueues a result for later delivery.
     * Returns true when the item was accepted, false when the durable queue is full
     * and the oldest entries had to be dropped (overflow). Callers can surface
     * the overflow condition to operators.
     */
    @Synchronized
    fun enqueue(context: Context, resultObj: JSONObject): Boolean {
        val current = readArrayInternal(context)
        var maxSeq = 0L
        for (i in 0 until current.length()) {
            maxSeq = maxOf(maxSeq, current.getJSONObject(i).optLong(SEQ_KEY, 0L))
        }
        val copy = JSONObject(resultObj.toString())
        copy.put(SEQ_KEY, maxSeq + 1)
        current.put(copy)
        var overflow = false
        while (current.length() > MAX_QUEUE_ITEMS) {
            current.remove(0)
            overflow = true
        }
        val written = writeArrayInternal(context, current)
        if (overflow) {
            Logx.w("TaskQueueStore", "offline results queue overflow; oldest entries dropped (max=$MAX_QUEUE_ITEMS)")
        }
        if (!written) {
            Logx.e("TaskQueueStore", "failed to persist offline results queue")
        }
        return written && !overflow
    }

    /** Reads the queued results without removing them. Entries leave only through [dropThrough], after the backend accepts them. */
    @Synchronized
    fun snapshotAll(context: Context): Snapshot {
        val current = readArrayInternal(context)
        var lastSeq = 0L
        val items = JSONArray()
        for (i in 0 until current.length()) {
            val obj = current.getJSONObject(i)
            lastSeq = maxOf(lastSeq, obj.optLong(SEQ_KEY, 0L))
            items.put(withoutSeq(obj))
        }
        return Snapshot(items, lastSeq)
    }

    /**
     * Removes entries up to and including [lastSeq]: the ones a successful sync just delivered.
     * Results queued meanwhile, or trimmed from the head during the send, are matched by sequence, not position.
     */
    @Synchronized
    fun dropThrough(context: Context, lastSeq: Long) {
        if (lastSeq <= 0L) return
        val current = readArrayInternal(context)
        val remaining = JSONArray()
        for (i in 0 until current.length()) {
            val obj = current.getJSONObject(i)
            if (obj.optLong(SEQ_KEY, 0L) > lastSeq) remaining.put(obj)
        }
        writeArrayInternal(context, remaining)
    }

    @Synchronized
    fun drainAll(context: Context): JSONArray {
        val drained = readArrayInternal(context)
        writeArrayInternal(context, JSONArray())
        val items = JSONArray()
        for (i in 0 until drained.length()) items.put(withoutSeq(drained.getJSONObject(i)))
        return items
    }

    // Commands this device has claimed, keyed by task_id. A command runs at most once. Its record is written as
    // "started" and made durable before the command runs, then becomes "done" with the answer. A record still
    // "started" on a later lease means the process died mid-command: it is answered as interrupted, never run again.
    private const val COMPLETED_FILE = "completed_results.enc"
    private const val MAX_COMPLETED = 200
    private const val MAX_COMPLETED_BYTES = 4 * 1024 * 1024
    private const val MAX_RETAINED_RESULT_BYTES = 512 * 1024
    private const val STATE_STARTED = "started"
    private const val STATE_DONE = "done"
    private const val STATE_EVICTED = "evicted"
    private const val MAX_TOMBSTONES = 10_000

    /**
     * Claims [taskId] before a command runs. Returns null when the command may run now; its "started" record is on disk.
     * Returns the answer to send instead when the task already ran or cannot be claimed safely. The command must not run then.
     */
    @Synchronized
    fun claim(context: Context, taskId: String, capability: String): JSONObject? {
        if (taskId.isEmpty()) return answer(taskId, capability, "missing_task_id")
        val arr = readArrayOrNull(context, COMPLETED_FILE)
            ?: return answer(taskId, capability, "completed_store_unreadable")
        val idx = indexOf(arr, taskId)
        if (idx >= 0) {
            val rec = arr.getJSONObject(idx)
            val state = rec.optString("state")
            if (state == STATE_DONE) {
                return rec.optJSONObject("result") ?: answer(taskId, capability, "result_missing")
            }
            if (state == STATE_EVICTED) {
                return answer(taskId, capability, "already_ran_result_evicted")
            }
            val interrupted = answer(taskId, rec.optString("capability", capability), "interrupted_before_result")
            rec.put("state", STATE_DONE).put("result", interrupted)
            return if (writeArrayInternal(context, arr, COMPLETED_FILE)) interrupted
            else answer(taskId, capability, "completed_store_unwritable")
        }
        arr.put(JSONObject().put("task_id", taskId).put("state", STATE_STARTED).put("capability", capability))
        return if (writeArrayInternal(context, arr, COMPLETED_FILE)) null
        else answer(taskId, capability, "completed_store_unwritable")
    }

    /** Records the answer for a claimed [taskId]. Answers over [MAX_RETAINED_RESULT_BYTES] keep only their status. */
    @Synchronized
    fun complete(context: Context, taskId: String, out: JSONObject) {
        if (taskId.isEmpty()) return
        val arr = readArrayOrNull(context, COMPLETED_FILE)
        if (arr == null) {
            Logx.e("TaskQueueStore", "completed store unreadable; answer for $taskId not recorded")
            return
        }
        val raw = out.toString()
        val stored = if (raw.toByteArray(StandardCharsets.UTF_8).size > MAX_RETAINED_RESULT_BYTES) {
            JSONObject()
                .put("task_id", taskId)
                .put("ok", out.optBoolean("ok", false))
                .put("capability", out.optString("capability"))
                .put("result", JSONObject().put("result_retained", false))
        } else JSONObject(raw)

        val kept = JSONArray()
        for (i in 0 until arr.length()) {
            val rec = arr.getJSONObject(i)
            if (rec.optString("task_id") != taskId) kept.put(rec)
        }
        kept.put(JSONObject().put("task_id", taskId).put("state", STATE_DONE).put("result", stored))
        trimCompleted(kept)
        if (!writeArrayInternal(context, kept, COMPLETED_FILE)) {
            Logx.e("TaskQueueStore", "completed store write failed; answer for $taskId not recorded")
        }
    }

    private fun trimCompleted(arr: JSONArray) {
        fun bytesOf(o: JSONObject): Int = o.toString().toByteArray(StandardCharsets.UTF_8).size
        var retained = 0
        var total = 0
        for (i in 0 until arr.length()) {
            val rec = arr.getJSONObject(i)
            if (rec.optString("state") == STATE_DONE) {
                retained++
                total += bytesOf(rec)
            }
        }
        var i = 0
        while ((retained > MAX_COMPLETED || total > MAX_COMPLETED_BYTES) && i < arr.length()) {
            val rec = arr.getJSONObject(i)
            if (rec.optString("state") == STATE_DONE) {
                total -= bytesOf(rec)
                retained--
                arr.put(i, JSONObject().put("task_id", rec.optString("task_id")).put("state", STATE_EVICTED))
            }
            i++
        }
        var tombstones = 0
        for (k in 0 until arr.length()) {
            if (arr.getJSONObject(k).optString("state") == STATE_EVICTED) tombstones++
        }
        var k = 0
        while (tombstones > MAX_TOMBSTONES && k < arr.length()) {
            if (arr.getJSONObject(k).optString("state") == STATE_EVICTED) {
                arr.remove(k)
                tombstones--
            } else {
                k++
            }
        }
    }

    private fun indexOf(arr: JSONArray, taskId: String): Int {
        for (i in 0 until arr.length()) {
            if (arr.getJSONObject(i).optString("task_id") == taskId) return i
        }
        return -1
    }

    private fun answer(taskId: String, capability: String, error: String): JSONObject =
        JSONObject()
            .put("task_id", taskId)
            .put("ok", false)
            .put("capability", capability)
            .put("result", JSONObject().put("ok", false).put("error", error))

    private fun withoutSeq(obj: JSONObject): JSONObject =
        JSONObject(obj.toString()).apply { remove(SEQ_KEY) }

    /** Null when the file exists but cannot be decrypted or parsed. An absent file reads as empty. */
    private fun readArrayOrNull(context: Context, fileName: String = QUEUE_FILE): JSONArray? {
        val file = File(context.applicationContext.filesDir, fileName)
        if (!file.exists() || !file.isFile) return JSONArray()
        return try {
            val bundle = file.readBytes()
            if (bundle.size <= 12) return null
            val iv = bundle.copyOfRange(0, 12)
            val ct = bundle.copyOfRange(12, bundle.size)
            val plain = decryptQueue(context, iv, ct)
            val arr = JSONArray(String(plain, StandardCharsets.UTF_8))
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                if (!obj.has(SEQ_KEY)) obj.put(SEQ_KEY, (i + 1).toLong())
            }
            arr
        } catch (_: Exception) {
            null
        }
    }

    private fun readArrayInternal(context: Context, fileName: String = QUEUE_FILE): JSONArray =
        readArrayOrNull(context, fileName) ?: JSONArray()

    /** Writes the array through a temp file, fsynced and renamed over the old one. Returns false if it did not land. */
    private fun writeArrayInternal(context: Context, arr: JSONArray, fileName: String = QUEUE_FILE): Boolean {
        return try {
            val plain = arr.toString().toByteArray(StandardCharsets.UTF_8)
            val key = deriveQueueKey(context)
            val iv = ByteArray(12).also { java.security.SecureRandom().nextBytes(it) }
            val ct = CryptoLayer.aesGcmEncrypt(key, iv, plain)
            key.fill(0)
            val bundle = ByteArray(iv.size + ct.size).apply {
                System.arraycopy(iv, 0, this, 0, iv.size)
                System.arraycopy(ct, 0, this, iv.size, ct.size)
            }
            val dir = context.applicationContext.filesDir
            if (!dir.exists()) dir.mkdirs()
            val target = File(dir, fileName)
            val tmp = File(dir, "$fileName.tmp")
            FileOutputStream(tmp).use { out ->
                out.write(bundle)
                out.flush()
                out.fd.sync()
            }
            tmp.renameTo(target)
        } catch (_: Exception) {
            false
        }
    }

    private fun queueRootKey(context: Context): ByteArray {
        val existing = SecureStore.getString(context, QUEUE_ROOT_KEY_NAME)
        if (existing != null) return CryptoLayer.b64Decode(existing)
        val fresh = SecureRandomSource.nextBytes(32)
        SecureStore.putString(context, QUEUE_ROOT_KEY_NAME, CryptoLayer.b64Encode(fresh))
        return fresh
    }

    private fun deriveQueueKey(context: Context): ByteArray {
        val root = queueRootKey(context)
        val salt = CryptoLayer.sha256("queue-salt:${DeviceAuth.deviceId(context)}".toByteArray(StandardCharsets.UTF_8))
        val key = KeyDerivation.deriveKey(root, salt, "platform-queue-key-v2".toByteArray(StandardCharsets.UTF_8), 32)
        root.fill(0)
        return key
    }

    private fun deriveLegacyQueueKey(context: Context): ByteArray {
        val psk = ConfigStore.getPsk(context)
        val salt = CryptoLayer.sha256("queue-salt:${DeviceAuth.deviceId(context)}".toByteArray(StandardCharsets.UTF_8))
        return KeyDerivation.deriveKey(psk, salt, "platform-queue-key-v1".toByteArray(StandardCharsets.UTF_8), 32)
    }

    private fun decryptQueue(context: Context, iv: ByteArray, ct: ByteArray): ByteArray {
        val current = deriveQueueKey(context)
        try {
            return CryptoLayer.aesGcmDecrypt(current, iv, ct)
        } catch (_: Exception) {
            // fall through to the legacy key
        } finally {
            current.fill(0)
        }
        val legacy = deriveLegacyQueueKey(context)
        try {
            return CryptoLayer.aesGcmDecrypt(legacy, iv, ct)
        } finally {
            legacy.fill(0)
        }
    }
}
