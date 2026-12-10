package com.platform.agent.crypto

import android.content.Context
import com.platform.agent.core.ConfigStore
import com.platform.agent.core.CryptoLayer
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Json
import com.platform.agent.core.Logx
import com.platform.agent.core.RatchetStore
import com.platform.agent.core.Routes
import com.platform.agent.net.HttpClient
import com.platform.agent.service.ImplantService
import org.bouncycastle.crypto.agreement.X25519Agreement
import org.bouncycastle.crypto.params.X25519PublicKeyParameters
import org.json.JSONObject
import java.nio.ByteBuffer
import java.security.SecureRandom
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

// Device side of backend device/handshake.rs (x3dh-lite-v1). Must stay identical to the server:
//   nonce  = 16 random bytes, sent to the server
//   salt   = returned by the server (SHA-256 of nonce)
//   dh     = X25519(client_priv, server_pub)
//   root   = HKDF-SHA256(ikm = psk || dh, salt = salt, info = "platform-x3dh-lite-v1:<device_id>")
object Handshake {
    private val resyncNeeded = AtomicBoolean(false)

    fun requestResync() {
        resyncNeeded.set(true)
        ImplantService.instance?.setActiveRatchet(null)
    }

    fun clearResyncFlag() {
        resyncNeeded.set(false)
    }

    fun isResyncNeeded(): Boolean = resyncNeeded.get()

    // Associated data for every ratchet message; the backend uses the same bytes.
    fun deviceAad(context: Context): ByteArray = uuidBytes(DeviceAuth.deviceId(context)) ?: ByteArray(0)

    fun performIfNeeded(context: Context): DoubleRatchet? {
        return RatchetStore.withLock {
            val resync = resyncNeeded.get()
            if (!resync) {
                RatchetStore.loadLocked(context)?.let { existing ->
                    ImplantService.instance?.setActiveRatchet(existing)
                    return@withLock existing
                }
            }
            if (!ConfigStore.hasProvisionedPsk(context)) {
                // A locally generated secret is unknown to the server; a handshake with it can never succeed.
                Logx.w("Handshake", "No provisioned PSK; handshake aborted")
                return@withLock null
            }
            val ratchet = runHandshake(context) ?: return@withLock null
            RatchetStore.saveLocked(context, ratchet)
            ImplantService.instance?.setActiveRatchet(ratchet)
            resyncNeeded.set(false)
            if (resync) Logx.w("Handshake", "Re-handshake complete")
            ratchet
        }
    }

    private fun runHandshake(context: Context): DoubleRatchet? {
        val deviceId = DeviceAuth.deviceId(context)
        if (uuidBytes(deviceId) == null) {
            Logx.w("Handshake", "Device id is not a UUID; enrollment required")
            return null
        }
        val (clientPriv, clientPub) = DoubleRatchet.generateX25519KeyPair()
        val nonce = ByteArray(16).also { SecureRandom().nextBytes(it) }
        val requestJson = JSONObject()
            .put("device_id", deviceId)
            .put("client_pub", CryptoLayer.b64Encode(clientPub.encoded))
            .put("nonce", CryptoLayer.b64Encode(nonce))
        val responseRaw = HttpClient.postJson(
            context = context,
            url = Routes.handshake(context),
            jsonBody = requestJson.toString()
        ) ?: return null

        val respJson = Json.parseObject(responseRaw) ?: run {
            Logx.w("Handshake", "Handshake response is not a JSON object: ${responseRaw.take(200)}")
            return null
        }
        val serverPubB64 = respJson.optString("server_ephemeral_pub", "")
        val saltB64 = respJson.optString("salt", "")
        if (serverPubB64.isBlank() || saltB64.isBlank()) {
            Logx.w("Handshake", "Handshake response lacks server_ephemeral_pub or salt")
            return null
        }
        val serverPub = CryptoLayer.b64Decode(serverPubB64)
        if (serverPub.size != 32) {
            Logx.w("Handshake", "Server public key has invalid length")
            return null
        }
        val salt = CryptoLayer.b64Decode(saltB64)

        val dh = ByteArray(32)
        try {
            val agreement = X25519Agreement()
            agreement.init(clientPriv)
            agreement.calculateAgreement(X25519PublicKeyParameters(serverPub, 0), dh, 0)
        } catch (ex: Exception) {
            Logx.w("Handshake", "X25519 agreement failed", ex)
            return null
        }
        if (dh.all { it == 0.toByte() }) {
            Logx.w("Handshake", "Degenerate shared secret rejected")
            return null
        }

        val psk = ConfigStore.getPsk(context)
        val ikm = psk + dh
        val info = "platform-x3dh-lite-v1:$deviceId".toByteArray(Charsets.UTF_8)
        val root = KeyDerivation.deriveKey(ikm, salt, info, 32)
        dh.fill(0)
        psk.fill(0)
        ikm.fill(0)
        val ratchet = DoubleRatchet.initializeSession(root)
        root.fill(0)
        return ratchet
    }

    private fun uuidBytes(id: String): ByteArray? {
        return try {
            val u = UUID.fromString(id)
            ByteBuffer.allocate(16).putLong(u.mostSignificantBits).putLong(u.leastSignificantBits).array()
        } catch (_: IllegalArgumentException) {
            null
        }
    }
}
