package com.platform.agent.crypto

import org.bouncycastle.crypto.generators.X25519KeyPairGenerator
import org.bouncycastle.crypto.params.X25519KeyGenerationParameters
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters
import org.bouncycastle.crypto.params.X25519PublicKeyParameters
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Mirrors backend crypto/ratchet.rs DoubleRatchet.
// Chain convention: "send-init" is the device-to-server chain, "recv-init" is the server-to-device chain.
// Message key = HMAC(chain, "msg-key"); next chain = HMAC(chain, "next-chain").
// AES-256-GCM, 12-byte random nonce, device UUID bytes as associated data.
class DoubleRatchet private constructor(
    private var sendChain: ByteArray,
    private var recvChain: ByteArray,
    private var sendCounter: Long,
    private var recvCounter: Long,
    private val skipped: MutableList<SkippedKey>
) {
    private class SkippedKey(val counter: Long, val key: ByteArray)

    fun encrypt(plaintext: ByteArray, aad: ByteArray): EnvelopeCodec.RatchetEnvelope {
        val msgKey = hmac(sendChain, MSG_LABEL)
        sendChain = hmac(sendChain, NEXT_LABEL)
        val nonce = ByteArray(12).also { SecureRandom().nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(msgKey, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(aad)
        val ciphertextWithTag = cipher.doFinal(plaintext)
        val counter = sendCounter
        sendCounter += 1
        return EnvelopeCodec.RatchetEnvelope(counter, b64(nonce), b64(ciphertextWithTag))
    }

    // State is advanced on a copy and committed only after authentication succeeds,
    // so a forged, replayed, or corrupt envelope cannot move the session.
    fun decrypt(envelope: EnvelopeCodec.RatchetEnvelope, aad: ByteArray): ByteArray {
        val nonce = Base64.getDecoder().decode(envelope.nonceBase64)
        require(nonce.size == 12) { "nonce must be 12 bytes" }
        val ciphertextWithTag = Base64.getDecoder().decode(envelope.ciphertextBase64)

        val candidate = copy()
        val msgKey = candidate.takeMessageKey(envelope.counter)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(msgKey, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(aad)
        val plaintext = cipher.doFinal(ciphertextWithTag)

        sendChain = candidate.sendChain
        recvChain = candidate.recvChain
        recvCounter = candidate.recvCounter
        skipped.clear()
        skipped.addAll(candidate.skipped)
        return plaintext
    }

    // Returns the message key for `counter`, advancing the receive chain and storing keys for any
    // skipped counters. Consumed or stale counters are rejected as replays.
    private fun takeMessageKey(counter: Long): ByteArray {
        val idx = skipped.indexOfFirst { it.counter == counter }
        if (idx >= 0) return skipped.removeAt(idx).key
        check(counter >= recvCounter) { "replayed or stale ratchet message" }
        check(counter - recvCounter <= MAX_RATCHET_SKIP) { "ratchet message counter too far ahead" }
        while (recvCounter < counter) {
            skipped.add(SkippedKey(recvCounter, hmac(recvChain, MSG_LABEL)))
            recvChain = hmac(recvChain, NEXT_LABEL)
            recvCounter += 1
        }
        val key = hmac(recvChain, MSG_LABEL)
        recvChain = hmac(recvChain, NEXT_LABEL)
        recvCounter += 1
        while (skipped.size > MAX_RATCHET_SKIP) skipped.removeAt(0)
        return key
    }

    private fun copy(): DoubleRatchet = DoubleRatchet(
        sendChain.copyOf(),
        recvChain.copyOf(),
        sendCounter,
        recvCounter,
        skipped.map { SkippedKey(it.counter, it.key.copyOf()) }.toMutableList()
    )

    fun serializeToJson(): String {
        val skippedJson = JSONArray()
        for (s in skipped) {
            skippedJson.put(JSONObject().put("c", s.counter).put("k", b64(s.key)))
        }
        return JSONObject()
            .put("schema", SCHEMA)
            .put("send", b64(sendChain))
            .put("recv", b64(recvChain))
            .put("sc", sendCounter)
            .put("rc", recvCounter)
            .put("skipped", skippedJson)
            .toString()
    }

    private fun b64(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)

    companion object {
        private const val SCHEMA = 2
        private const val MAX_RATCHET_SKIP = 256L
        private val MSG_LABEL = "msg-key".toByteArray(Charsets.UTF_8)
        private val NEXT_LABEL = "next-chain".toByteArray(Charsets.UTF_8)

        fun generateX25519KeyPair(): Pair<X25519PrivateKeyParameters, X25519PublicKeyParameters> {
            val gen = X25519KeyPairGenerator()
            // 13.15: key generation uses the strong source.
            gen.init(X25519KeyGenerationParameters(SecureRandomSource.instance))
            val pair = gen.generateKeyPair()
            return Pair(
                pair.private as X25519PrivateKeyParameters,
                pair.public as X25519PublicKeyParameters
            )
        }

        // Device end of the session.
        fun initializeSession(rootKey: ByteArray): DoubleRatchet = DoubleRatchet(
            sendChain = hmac(rootKey, "send-init".toByteArray(Charsets.UTF_8)),
            recvChain = hmac(rootKey, "recv-init".toByteArray(Charsets.UTF_8)),
            sendCounter = 0L,
            recvCounter = 0L,
            skipped = mutableListOf()
        )

        // Server end of the session: mirror of initializeSession, matching backend RatchetState::init.
        fun initializeServerSession(rootKey: ByteArray): DoubleRatchet = DoubleRatchet(
            sendChain = hmac(rootKey, "recv-init".toByteArray(Charsets.UTF_8)),
            recvChain = hmac(rootKey, "send-init".toByteArray(Charsets.UTF_8)),
            sendCounter = 0L,
            recvCounter = 0L,
            skipped = mutableListOf()
        )

        // Throws if the stored state was written under a different schema generation.
        fun deserializeFromJson(raw: String): DoubleRatchet {
            val obj = JSONObject(raw)
            check(obj.optInt("schema", 0) == SCHEMA) { "ratchet state schema mismatch; re-handshake" }
            val skippedJson = obj.optJSONArray("skipped") ?: JSONArray()
            val skipped = mutableListOf<SkippedKey>()
            for (i in 0 until skippedJson.length()) {
                val item = skippedJson.getJSONObject(i)
                skipped.add(SkippedKey(item.getLong("c"), Base64.getDecoder().decode(item.getString("k"))))
            }
            return DoubleRatchet(
                sendChain = Base64.getDecoder().decode(obj.getString("send")),
                recvChain = Base64.getDecoder().decode(obj.getString("recv")),
                sendCounter = obj.getLong("sc"),
                recvCounter = obj.getLong("rc"),
                skipped = skipped
            )
        }

        private fun hmac(key: ByteArray, data: ByteArray): ByteArray {
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(key, "HmacSHA256"))
            return mac.doFinal(data)
        }
    }
}
