package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Clock
import com.platform.agent.core.Const
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Json
import com.platform.agent.core.Logx
import com.platform.agent.core.RatchetStore
import com.platform.agent.core.Routes
import com.platform.agent.crypto.DoubleRatchet
import com.platform.agent.crypto.EnvelopeCodec
import com.platform.agent.crypto.Handshake
import com.platform.agent.modules.ModuleRegistry
import com.platform.agent.service.TaskQueueStore
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.util.concurrent.atomic.AtomicLong

object Poller {
    private val currentBackoffMs = AtomicLong(Const.BASE_BACKOFF_MS)

    fun pollOnce(context: Context, ratchet: DoubleRatchet?): Boolean {
        if (ratchet == null || Handshake.isResyncNeeded()) {
            // No valid session: the server would lease and encrypt commands that cannot be decrypted here.
            Logx.w("Poller", "No active session; skipping poll to avoid consuming undecryptable commands")
            return false
        }

        // Send a snapshot and remove it only after a 2xx: a dropped connection loses nothing.
        val snapshot = TaskQueueStore.snapshotAll(context)
        val sendAad = Handshake.deviceAad(context)

        val encryptedResults = RatchetStore.withLock {
            val out = JSONArray()
            for (i in 0 until snapshot.items.length()) {
                val plain = snapshot.items.getJSONObject(i).toString().toByteArray(StandardCharsets.UTF_8)
                out.put(ratchet.encrypt(plain, sendAad).toJson())
            }
            if (snapshot.items.length() > 0) {
                // Persist the advanced send chain before transmitting so message keys are never reused after a crash.
                RatchetStore.saveLocked(context, ratchet)
            }
            out
        }

        val reqBody = JSONObject()
            .put("device_id", DeviceAuth.deviceId(context))
            .put("ts", Clock.wallMillis())
            .put("queued_results", encryptedResults)
            .toString()

        val rawResponse = HttpClient.postJson(context, Routes.poll(context), reqBody)
        if (rawResponse == null) {
            val nextDelay = (currentBackoffMs.get() * 2).coerceAtMost(Const.MAX_BACKOFF_MS)
            currentBackoffMs.set(nextDelay)
            Logx.w("Poller", "Sync failed; ${snapshot.items.length()} results stay queued; next backoff=${nextDelay}ms")
            return false
        }

        TaskQueueStore.dropThrough(context, snapshot.lastSeq)
        currentBackoffMs.set(Const.BASE_BACKOFF_MS)

        val respJson = Json.parseObject(rawResponse) ?: return true
        val commands = respJson.optJSONArray("commands") ?: return true
        val aad = Handshake.deviceAad(context)

        val decryptedCommands = mutableListOf<String>()
        var desynced = false

        RatchetStore.withLock {
            for (i in 0 until commands.length()) {
                val item = commands.opt(i) ?: continue
                if (item !is JSONObject) continue
                val decryptedCmd = try {
                    String(ratchet.decrypt(EnvelopeCodec.fromJsonObject(item), aad), StandardCharsets.UTF_8)
                } catch (ex: Exception) {
                    Logx.w("Poller", "Command decrypt failed; requesting re-handshake", ex)
                    desynced = true
                    break
                }
                decryptedCommands.add(decryptedCmd)
            }
            if (decryptedCommands.isNotEmpty() || desynced) {
                RatchetStore.saveLocked(context, ratchet)
            }
        }

        for (cmdJson in decryptedCommands) {
            TaskQueueStore.enqueue(context, ModuleRegistry.dispatchEnvelope(context, cmdJson))
        }

        if (desynced) {
            Handshake.requestResync()
            return false
        }
        return true
    }

    fun currentBackoffMillis(): Long = currentBackoffMs.get()

    fun resetBackoff() {
        currentBackoffMs.set(Const.BASE_BACKOFF_MS)
    }
}
