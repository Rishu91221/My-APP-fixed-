package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceAdminHelper
import org.json.JSONObject

object DeviceAdminStatusModule : ImplantModule {
    override val commandName = "device_admin_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return DeviceAdminHelper.statusJson(context)
    }
}
