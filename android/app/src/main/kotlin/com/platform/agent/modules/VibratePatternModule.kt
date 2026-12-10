package com.platform.agent.modules

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import org.json.JSONArray
import org.json.JSONObject

object VibratePatternModule : ImplantModule {
    override val commandName = "vibrate_pattern"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val vibrator = if (Build.VERSION.SDK_INT >= 31) {
                val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            }
            if (!vibrator.hasVibrator()) {
                return JSONObject().put("ok", false).put("error", "no_vibrator")
            }
            val duration = params.optLong("duration_ms", 200L).coerceIn(20L, 5000L)
            val patternArr = params.optJSONArray("pattern")
            if (patternArr != null && patternArr.length() > 0) {
                val pattern = LongArray(patternArr.length()) { i -> patternArr.optLong(i, 100L).coerceIn(0L, 5000L) }
                if (Build.VERSION.SDK_INT >= 26) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator.vibrate(pattern, -1)
                }
                return JSONObject().put("ok", true).put("mode", "pattern").put("steps", pattern.size)
            }
            if (Build.VERSION.SDK_INT >= 26) {
                val amplitude = params.optInt("amplitude", VibrationEffect.DEFAULT_AMPLITUDE)
                vibrator.vibrate(VibrationEffect.createOneShot(duration, amplitude))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(duration)
            }
            JSONObject().put("ok", true).put("mode", "oneshot").put("duration_ms", duration)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "vibrate_failed")
        }
    }
}
