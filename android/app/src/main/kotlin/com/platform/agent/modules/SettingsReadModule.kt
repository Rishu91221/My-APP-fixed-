package com.platform.agent.modules

import android.content.Context
import android.provider.Settings
import org.json.JSONObject

object SettingsReadModule : ImplantModule {
    override val commandName = "settings_read"

    private val allowedSystemKeys = setOf(
        Settings.System.SCREEN_OFF_TIMEOUT,
        Settings.System.SCREEN_BRIGHTNESS,
        Settings.System.SCREEN_BRIGHTNESS_MODE,
        Settings.System.SOUND_EFFECTS_ENABLED
    )

    private val allowedSecureKeys = setOf(
        Settings.Secure.ANDROID_ID,
        Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
        Settings.Secure.LOCATION_MODE,
        Settings.Secure.DEFAULT_INPUT_METHOD
    )

    private val allowedGlobalKeys = setOf(
        Settings.Global.ADB_ENABLED,
        Settings.Global.AIRPLANE_MODE_ON,
        Settings.Global.AUTO_TIME,
        Settings.Global.AUTO_TIME_ZONE,
        Settings.Global.STAY_ON_WHILE_PLUGGED_IN,
        Settings.Global.WIFI_ON
    )

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val scope = params.optString("scope", "global").lowercase()
        val key = params.optString("key", "").trim()
        if (key.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "missing_key")
        }

        return try {
            val value: String? = when (scope) {
                "system" -> {
                    if (key !in allowedSystemKeys) return denied(scope, key)
                    Settings.System.getString(context.contentResolver, key)
                }
                "secure" -> {
                    if (key !in allowedSecureKeys) return denied(scope, key)
                    Settings.Secure.getString(context.contentResolver, key)
                }
                "global" -> {
                    if (key !in allowedGlobalKeys) return denied(scope, key)
                    Settings.Global.getString(context.contentResolver, key)
                }
                else -> return JSONObject().put("ok", false).put("error", "invalid_scope").put("scope", scope)
            }

            JSONObject()
                .put("ok", true)
                .put("scope", scope)
                .put("key", key)
                .put("value", value ?: JSONObject.NULL)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "settings_read_failed")
        }
    }

    private fun denied(scope: String, key: String): JSONObject =
        JSONObject()
            .put("ok", false)
            .put("error", "setting_key_not_allowlisted")
            .put("scope", scope)
            .put("key", key)
}
