package com.platform.agent.modules

import android.app.ActivityManager
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object RunningServicesModule : ImplantModule {
    override val commandName = "running_services"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val limit = params.optInt("limit", 50).coerceIn(1, 200)
            @Suppress("DEPRECATION")
            val services = am.getRunningServices(limit)
            val arr = JSONArray()
            for (s in services) {
                arr.put(
                    JSONObject()
                        .put("package", s.service.packageName)
                        .put("class", s.service.className)
                        .put("pid", s.pid)
                        .put("uid", s.uid)
                        .put("process", s.process)
                        .put("active_since", s.activeSince)
                        .put("started", s.started)
                        .put("client_count", s.clientCount)
                        .put("foreground", s.foreground)
                )
            }
            JSONObject().put("ok", true).put("count", arr.length()).put("services", arr)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "running_services_failed")
        }
    }
}
