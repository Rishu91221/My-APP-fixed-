package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoSuspendAppModule : ImplantModule {
    override val commandName = "do_suspend_app"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val raw = params.optString("packages", params.optString("package", "")).trim()
            if (raw.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "missing_package")
            }
            val packages = raw.split(',').map { it.trim() }.filter { it.isNotEmpty() }
            val suspended = params.optBoolean("suspended", true)
            val result = DeviceOwnerHelper.suspendPackages(context, packages, suspended)
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_suspend_app_failed")
        }
    }
}
