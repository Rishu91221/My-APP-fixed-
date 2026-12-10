package com.platform.agent.core

import android.content.Context
import android.content.SharedPreferences

object ConfigStore {
    private const val PREFS_NAME = "platform_config_store"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_DEVICE_ID = "device_id"
    // Must match DeviceAuth.KEY_PSK_HEX, where enrollment stores the server-issued PSK.
    private const val KEY_PSK_HEX = "x3dh_psk_hex"
    // Local at-rest key material only; never the handshake PSK.
    private const val KEY_LOCAL_SEED = "local_at_rest_seed"
    // Empty until enrolment writes the dashboard origin. Network calls are refused while it is empty.
    private const val DEFAULT_SERVER_URL = ""

    private lateinit var prefs: SharedPreferences

    fun init(context: Context) {
        prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (getDeviceId(context).isBlank()) {
            val generated = DeviceAuth.ensureDeviceId(context)
            setString(context, KEY_DEVICE_ID, generated)
        }
        if (getServerUrl(context).isBlank()) {
            setString(context, KEY_SERVER_URL, DEFAULT_SERVER_URL)
        }
    }

    fun getServerUrl(context: Context): String {
        if (!::prefs.isInitialized) init(context)
        val raw = prefs.getString(KEY_SERVER_URL, DEFAULT_SERVER_URL) ?: DEFAULT_SERVER_URL
        return raw.trim().trimEnd('/')
    }

    fun setServerUrl(context: Context, url: String) {
        if (!::prefs.isInitialized) init(context)
        prefs.edit().putString(KEY_SERVER_URL, url.trim().trimEnd('/')).apply()
    }

    fun getDeviceId(context: Context): String {
        if (!::prefs.isInitialized) init(context)
        return prefs.getString(KEY_DEVICE_ID, "") ?: ""
    }

    fun setDeviceId(context: Context, deviceId: String) {
        if (!::prefs.isInitialized) init(context)
        prefs.edit().putString(KEY_DEVICE_ID, deviceId.trim()).apply()
    }

    fun getPsk(context: Context): ByteArray {
        if (!::prefs.isInitialized) init(context)
        val storedHex = SecureStore.getString(context, KEY_PSK_HEX)
        if (!storedHex.isNullOrBlank()) {
            return CryptoLayer.hexDecode(storedHex)
        }
        val localHex = SecureStore.getString(context, KEY_LOCAL_SEED)
        if (!localHex.isNullOrBlank()) return CryptoLayer.hexDecode(localHex)
        val seed = com.platform.agent.crypto.SecureRandomSource.nextBytes(32)
        SecureStore.putString(context, KEY_LOCAL_SEED, CryptoLayer.hexEncode(seed))
        return seed
    }

    fun hasProvisionedPsk(context: Context): Boolean {
        if (!::prefs.isInitialized) init(context)
        return !SecureStore.getString(context, KEY_PSK_HEX).isNullOrBlank()
    }

    fun setPsk(context: Context, psk: ByteArray) {
        if (!::prefs.isInitialized) init(context)
        SecureStore.putString(context, KEY_PSK_HEX, CryptoLayer.hexEncode(psk))
    }

    fun setString(context: Context, key: String, value: String) {
        if (!::prefs.isInitialized) init(context)
        prefs.edit().putString(key, value).apply()
    }

    fun getString(context: Context, key: String, default: String = ""): String {
        if (!::prefs.isInitialized) init(context)
        return prefs.getString(key, default) ?: default
    }

    fun setLong(context: Context, key: String, value: Long) {
        if (!::prefs.isInitialized) init(context)
        prefs.edit().putLong(key, value).apply()
    }

    fun getLong(context: Context, key: String, default: Long = 0L): Long {
        if (!::prefs.isInitialized) init(context)
        return prefs.getLong(key, default)
    }
}
