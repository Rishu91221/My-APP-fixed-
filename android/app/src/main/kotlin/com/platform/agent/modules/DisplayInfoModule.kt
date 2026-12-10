package com.platform.agent.modules

import android.content.Context
import android.os.Build
import android.util.DisplayMetrics
import android.view.WindowManager
import org.json.JSONObject

object DisplayInfoModule : ImplantModule {
    override val commandName = "display_info"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val metrics = DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(metrics)
            val rotation = try {
                @Suppress("DEPRECATION")
                wm.defaultDisplay.rotation
            } catch (_: Exception) {
                0
            }
            val brightness = try {
                android.provider.Settings.System.getInt(
                    context.contentResolver,
                    android.provider.Settings.System.SCREEN_BRIGHTNESS
                )
            } catch (_: Exception) {
                -1
            }
            JSONObject()
                .put("ok", true)
                .put("width", metrics.widthPixels)
                .put("height", metrics.heightPixels)
                .put("density_dpi", metrics.densityDpi)
                .put("density", metrics.density.toDouble())
                .put("xdpi", metrics.xdpi.toDouble())
                .put("ydpi", metrics.ydpi.toDouble())
                .put("rotation", rotation)
                .put("brightness_0_255", brightness)
                .put("sdk", Build.VERSION.SDK_INT)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "display_failed")
        }
    }
}
