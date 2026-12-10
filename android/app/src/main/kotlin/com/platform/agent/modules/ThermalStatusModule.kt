package com.platform.agent.modules

import android.content.Context
import android.os.Build
import android.os.PowerManager
import org.json.JSONObject

object ThermalStatusModule : ImplantModule {
    override val commandName = "thermal_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            if (Build.VERSION.SDK_INT < 29) {
                return JSONObject().put("ok", true).put("supported", false).put("sdk", Build.VERSION.SDK_INT)
            }
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            val status = pm.currentThermalStatus
            val name = when (status) {
                PowerManager.THERMAL_STATUS_NONE -> "none"
                PowerManager.THERMAL_STATUS_LIGHT -> "light"
                PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
                PowerManager.THERMAL_STATUS_SEVERE -> "severe"
                PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
                PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
                PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
                else -> "unknown"
            }
            JSONObject()
                .put("ok", true)
                .put("supported", true)
                .put("status", status)
                .put("status_name", name)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "thermal_failed")
        }
    }
}
