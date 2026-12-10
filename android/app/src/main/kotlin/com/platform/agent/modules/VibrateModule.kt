package com.platform.agent.modules

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import org.json.JSONObject

object VibrateModule : ImplantModule {
    override val commandName = "vibrate"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val durationMs = params.optLong("duration_ms", 400L).coerceIn(50L, 10_000L)
        val amplitude = params.optInt("amplitude", 180).coerceIn(1, 255)

        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }

        if (vibrator == null || !vibrator.hasVibrator()) {
            return JSONObject().put("ok", false).put("error", "vibrator_unavailable")
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val effect = VibrationEffect.createOneShot(durationMs, amplitude)
                vibrator.vibrate(effect)
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(durationMs)
            }
            JSONObject().put("ok", true).put("duration_ms", durationMs).put("amplitude", amplitude)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "vibrate_failed")
        }
    }
}
