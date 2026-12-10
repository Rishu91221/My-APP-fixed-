package com.platform.agent.core

import android.content.Context
import android.provider.Settings
import com.platform.agent.crypto.Handshake
import okhttp3.Request
import java.nio.charset.StandardCharsets
import java.util.UUID

object DeviceAuth {
    private const val PREFS_NAME = "platform_device_auth"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_SECRET_HEX = "hmac_secret_hex"
    private const val KEY_PSK_HEX = "x3dh_psk_hex"
    const val KEY_OPERATOR_PUB = "operator_pub_hex"
    private val UUID_SHAPE = Regex("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")

    fun ensureDeviceId(context: Context): String {
        val appCtx = context.applicationContext
        val prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.getString(KEY_DEVICE_ID, null)
            ?.trim()
            ?.lowercase()
            ?.takeIf { UUID_SHAPE.matches(it) }
            ?.let { return it }

        val configId = ConfigStore.getDeviceId(appCtx).trim().lowercase()
        if (UUID_SHAPE.matches(configId)) {
            prefs.edit().putString(KEY_DEVICE_ID, configId).apply()
            return configId
        }

        val androidId = try {
            Settings.Secure.getString(appCtx.contentResolver, Settings.Secure.ANDROID_ID)
        } catch (_: Exception) {
            null
        }

        val id = if (!androidId.isNullOrBlank()) {
            UUID.nameUUIDFromBytes("platform-node:${androidId.trim()}".toByteArray(StandardCharsets.UTF_8)).toString()
        } else {
            UUID.randomUUID().toString()
        }
        prefs.edit().putString(KEY_DEVICE_ID, id).apply()
        ConfigStore.setDeviceId(appCtx, id)
        return id
    }

    fun provision(
        context: Context,
        deviceId: String,
        hmacKeyHex: String,
        pskHex: String,
        operatorPubHex: String
    ) {
        val appCtx = context.applicationContext
        val normalizedId = deviceId.trim().lowercase()
        require(UUID_SHAPE.matches(normalizedId)) { "device id is not a UUID" }

        RatchetStore.clear(appCtx)
        Handshake.clearResyncFlag()

        appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DEVICE_ID, normalizedId)
            .apply()
        ConfigStore.setDeviceId(appCtx, normalizedId)

        setAuthSecret(appCtx, CryptoLayer.hexDecode(hmacKeyHex))
        SecureStore.putString(appCtx, KEY_PSK_HEX, pskHex.trim().lowercase())
        SecureStore.putString(appCtx, KEY_OPERATOR_PUB, operatorPubHex.trim().lowercase())
    }

    fun isProvisioned(context: Context): Boolean {
        val secret = SecureStore.getString(context, KEY_SECRET_HEX)
        val pub = SecureStore.getString(context, KEY_OPERATOR_PUB)
        return !secret.isNullOrBlank() && !pub.isNullOrBlank()
    }

    fun deviceId(context: Context): String = ensureDeviceId(context)

    fun authSecret(context: Context): ByteArray {
        val cached = SecureStore.getString(context, KEY_SECRET_HEX)
            ?: throw IllegalStateException("device not provisioned: missing hmac key")
        return CryptoLayer.hexDecode(cached)
    }

    fun setAuthSecret(context: Context, secretBytes: ByteArray) {
        val hex = CryptoLayer.hexEncode(secretBytes)
        SecureStore.putString(context, KEY_SECRET_HEX, hex)
    }

    fun signRequest(
        context: Context,
        method: String,
        path: String,
        timestampSec: Long,
        nonce: String,
        bodyBytes: ByteArray
    ): String {
        val secret = authSecret(context)
        val out = java.io.ByteArrayOutputStream()
        out.write(method.uppercase().toByteArray(StandardCharsets.UTF_8))
        out.write('\n'.code)
        out.write(path.toByteArray(StandardCharsets.UTF_8))
        out.write('\n'.code)
        out.write(timestampSec.toString().toByteArray(StandardCharsets.UTF_8))
        out.write('\n'.code)
        out.write(nonce.toByteArray(StandardCharsets.UTF_8))
        out.write('\n'.code)
        out.write(bodyBytes)
        return CryptoLayer.hexEncode(CryptoLayer.hmacSha256(secret, out.toByteArray()))
    }

    fun attachHeaders(
        context: Context,
        builder: Request.Builder,
        method: String,
        url: String,
        bodyBytes: ByteArray = ByteArray(0)
    ) {
        val devId = deviceId(context)
        val ts = Clock.wallSeconds()
        val nonce = UUID.randomUUID().toString()
        val path = java.net.URI(url).rawPath?.takeIf { it.isNotEmpty() } ?: "/"
        val sig = try {
            signRequest(context, method, path, ts, nonce, bodyBytes)
        } catch (ex: IllegalStateException) {
            Logx.w("DeviceAuth", "Request to $path not signed: ${ex.message}")
            return
        }
        builder
            .header("X-Device-Id", devId)
            .header("X-Auth-Ts", ts.toString())
            .header("X-Auth-Nonce", nonce)
            .header("X-Auth-Sig", sig)
    }
}
