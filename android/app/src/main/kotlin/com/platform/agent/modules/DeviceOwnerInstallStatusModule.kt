package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerInstallStatusModule : ImplantModule {
    override val commandName = "do_install_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val result = DeviceOwnerHelper.packageOperationStatus(
                context,
                params.optString("operation", "install"),
                params.optInt("session_id", -1),
                params.optString("package", ""),
            )
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_install_status_failed")
        }
    }
}
