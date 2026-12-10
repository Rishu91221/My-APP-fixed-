package com.platform.agent.modules

import android.app.admin.DevicePolicyManager
import android.content.Context
import android.os.Build
import android.os.UserManager
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object WorkProfileStatusModule : ImplantModule {
    override val commandName = "work_profile_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val um = context.getSystemService(Context.USER_SERVICE) as UserManager
            val isDo = DeviceOwnerHelper.isDeviceOwner(context)
            val isPo = DeviceOwnerHelper.isProfileOwner(context)
            val isManagedProfile = if (Build.VERSION.SDK_INT >= 30) {
                try { um.isManagedProfile } catch (_: Exception) { false }
            } else {
                try {
                    @Suppress("DEPRECATION")
                    dpm.isProfileOwnerApp(context.packageName)
                } catch (_: Exception) {
                    false
                }
            }
            JSONObject()
                .put("ok", true)
                .put("device_owner", isDo)
                .put("profile_owner", isPo)
                .put("managed_profile", isManagedProfile)
                .put("management_mode", when {
                    isDo -> "fully_managed"
                    isPo || isManagedProfile -> "work_profile"
                    else -> "unmanaged"
                })
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "work_profile_status_failed")
        }
    }
}
