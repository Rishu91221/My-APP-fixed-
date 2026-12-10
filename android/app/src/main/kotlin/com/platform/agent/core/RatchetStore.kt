package com.platform.agent.core

import android.content.Context
import com.platform.agent.crypto.DoubleRatchet
import java.io.File
import java.nio.charset.StandardCharsets

object RatchetStore {
    private const val FILE_NAME = "ratchet_session_state.enc"
    private const val TMP_NAME = "ratchet_session_state.tmp"
    private val lock = Any()

    fun <T> withLock(block: () -> T): T = synchronized(lock, block)

    fun save(context: Context, ratchet: DoubleRatchet) {
        synchronized(lock) {
            saveLocked(context, ratchet)
        }
    }

    fun load(context: Context): DoubleRatchet? {
        return synchronized(lock) {
            loadLocked(context)
        }
    }

    fun clear(context: Context) {
        synchronized(lock) {
            clearLocked(context)
        }
    }

    internal fun saveLocked(context: Context, ratchet: DoubleRatchet) {
        val serialized = ratchet.serializeToJson()
        val encrypted = encryptState(context, serialized.toByteArray(StandardCharsets.UTF_8))
        val dir = context.applicationContext.filesDir
        if (!dir.exists()) dir.mkdirs()

        val tmpFile = File(dir, TMP_NAME)
        val outFile = File(dir, FILE_NAME)
        tmpFile.writeBytes(encrypted)
        if (!tmpFile.renameTo(outFile)) {
            outFile.writeBytes(encrypted)
            tmpFile.delete()
        }
    }

    internal fun loadLocked(context: Context): DoubleRatchet? {
        val outFile = File(context.applicationContext.filesDir, FILE_NAME)
        if (!outFile.exists() || !outFile.isFile) return null
        return try {
            val encrypted = outFile.readBytes()
            val plain = decryptState(context, encrypted)
            DoubleRatchet.deserializeFromJson(String(plain, StandardCharsets.UTF_8))
        } catch (ex: Exception) {
            // Unreadable state (e.g. after reprovisioning changed the key) is treated as "no session"; log why.
            Logx.w("RatchetStore", "Stored ratchet unreadable; treating as no session: ${ex.message}", ex)
            null
        }
    }

    internal fun clearLocked(context: Context) {
        File(context.applicationContext.filesDir, FILE_NAME).delete()
        File(context.applicationContext.filesDir, TMP_NAME).delete()
    }

    private fun encryptState(context: Context, rawJson: ByteArray): ByteArray {
        val key = deriveStorageKey(context)
        // 13.15: per-write nonce uses the regular SecureRandom.
        val iv = ByteArray(12).also { java.security.SecureRandom().nextBytes(it) }
        val ct = CryptoLayer.aesGcmEncrypt(key, iv, rawJson)
        key.fill(0)
        return ByteArray(iv.size + ct.size).apply {
            System.arraycopy(iv, 0, this, 0, iv.size)
            System.arraycopy(ct, 0, this, iv.size, ct.size)
        }
    }

    private fun decryptState(context: Context, bundle: ByteArray): ByteArray {
        require(bundle.size > 12) { "Ratchet state bundle too short" }
        val key = deriveStorageKey(context)
        val iv = bundle.copyOfRange(0, 12)
        val ct = bundle.copyOfRange(12, bundle.size)
        return try {
            CryptoLayer.aesGcmDecrypt(key, iv, ct)
        } finally {
            key.fill(0)
        }
    }

    private fun deriveStorageKey(context: Context): ByteArray {
        val psk = ConfigStore.getPsk(context)
        val salt = CryptoLayer.sha256("ratchet-store-salt:${DeviceAuth.deviceId(context)}".toByteArray(StandardCharsets.UTF_8))
        return try {
            CryptoLayer.hkdfSha256(psk, salt, "platform-ratchet-store-v1".toByteArray(StandardCharsets.UTF_8), 32)
        } finally {
            psk.fill(0)
        }
    }
}
