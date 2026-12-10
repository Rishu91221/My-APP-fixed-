package com.platform.agent.modules

import android.content.Context
import android.os.SystemClock
import org.json.JSONObject

object UptimeInfoModule : ImplantModule {
    override val commandName = "uptime_info"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            JSONObject()
                .put("ok", true)
                .put("elapsed_realtime_ms", SystemClock.elapsedRealtime())
                .put("uptime_ms", SystemClock.uptimeMillis())
                .put("current_thread_time_ms", SystemClock.currentThreadTimeMillis())
                .put("wall_ms", System.currentTimeMillis())
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "uptime_failed")
        }
    }
}
