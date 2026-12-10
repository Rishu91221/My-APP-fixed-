package com.platform.agent.modules

import android.content.Context
import android.provider.Settings
import org.json.JSONObject

object BrightnessModule : ImplantModule {
    override val commandName = "brightness"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val cr = context.contentResolver
            val current = try {
                Settings.System.getInt(cr, Settings.System.SCREEN_BRIGHTNESS)
            } catch (_: Exception) {
                -1
            }
            val mode = try {
                Settings.System.getInt(cr, Settings.System.SCREEN_BRIGHTNESS_MODE)
            } catch (_: Exception) {
                -1
            }
            var wrote = false
            if (params.has("value")) {
                val v = params.optInt("value", current).coerceIn(0, 255)
                // Requires WRITE_SETTINGS; may fail without it
                wrote = try {
                    Settings.System.putInt(cr, Settings.System.SCREEN_BRIGHTNESS, v)
                    true
                } catch (_: Exception) {
                    false
                }
            }
            val after = try {
                Settings.System.getInt(cr, Settings.System.SCREEN_BRIGHTNESS)
            } catch (_: Exception) {
                current
            }
            JSONObject()
                .put("ok", true)
                .put("brightness", after)
                .put("mode", mode)
                .put("mode_name", if (mode == Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC) "auto" else "manual")
                .put("write_attempted", params.has("value"))
                .put("write_ok", wrote)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "brightness_failed")
        }
    }
}
