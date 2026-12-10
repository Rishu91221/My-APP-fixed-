package com.platform.agent.modules

import android.content.Context
import android.media.AudioManager
import org.json.JSONObject

object RingerVolumeModule : ImplantModule {
    override val commandName = "ringer_volume"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val mode = when (am.ringerMode) {
                AudioManager.RINGER_MODE_SILENT -> "silent"
                AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
                AudioManager.RINGER_MODE_NORMAL -> "normal"
                else -> "unknown"
            }
            val setMode = params.optString("set_mode", "").trim().lowercase()
            if (setMode.isNotEmpty()) {
                val target = when (setMode) {
                    "silent" -> AudioManager.RINGER_MODE_SILENT
                    "vibrate" -> AudioManager.RINGER_MODE_VIBRATE
                    "normal" -> AudioManager.RINGER_MODE_NORMAL
                    else -> -1
                }
                if (target >= 0) am.ringerMode = target
            }
            val stream = when (params.optString("stream", "music").lowercase()) {
                "ring" -> AudioManager.STREAM_RING
                "alarm" -> AudioManager.STREAM_ALARM
                "notification" -> AudioManager.STREAM_NOTIFICATION
                "voice", "call" -> AudioManager.STREAM_VOICE_CALL
                "system" -> AudioManager.STREAM_SYSTEM
                else -> AudioManager.STREAM_MUSIC
            }
            if (params.has("set_volume")) {
                val vol = params.optInt("set_volume", -1)
                val max = am.getStreamMaxVolume(stream)
                if (vol in 0..max) am.setStreamVolume(stream, vol, 0)
            }
            JSONObject()
                .put("ok", true)
                .put("ringer_mode", when (am.ringerMode) {
                    AudioManager.RINGER_MODE_SILENT -> "silent"
                    AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
                    AudioManager.RINGER_MODE_NORMAL -> "normal"
                    else -> "unknown"
                })
                .put("music_volume", am.getStreamVolume(AudioManager.STREAM_MUSIC))
                .put("music_max", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
                .put("ring_volume", am.getStreamVolume(AudioManager.STREAM_RING))
                .put("ring_max", am.getStreamMaxVolume(AudioManager.STREAM_RING))
                .put("alarm_volume", am.getStreamVolume(AudioManager.STREAM_ALARM))
                .put("notification_volume", am.getStreamVolume(AudioManager.STREAM_NOTIFICATION))
                .put("previous_mode_read", mode)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "ringer_failed")
        }
    }
}
