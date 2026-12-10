package com.platform.agent.modules

import android.app.admin.DevicePolicyManager
import android.app.admin.SystemUpdatePolicy
import android.content.Context
import android.os.Build
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoOsUpdatePolicyModule : ImplantModule {
    override val commandName = "do_os_update_policy"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        if (!DeviceOwnerHelper.isDeviceOwner(context)) {
            return JSONObject().put("ok", false).put("error", "not_device_owner")
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            val mode = params.optString("mode", "automatic").lowercase()
            val policy = when (mode) {
                "none", "postpone" -> SystemUpdatePolicy.createPostponeInstallPolicy()
                "window" -> {
                    val start = params.optInt("window_start_min", 120)
                    val end = params.optInt("window_end_min", 240)
                    SystemUpdatePolicy.createWindowedInstallPolicy(start, end)
                }
                else -> SystemUpdatePolicy.createAutomaticInstallPolicy()
            }
            DeviceOwnerHelper.dpm(context).setSystemUpdatePolicy(DeviceOwnerHelper.adminComponent(context), policy)
            JSONObject().put("ok", true).put("mode", mode)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "os_update_policy_failed")
        }
    }
}
