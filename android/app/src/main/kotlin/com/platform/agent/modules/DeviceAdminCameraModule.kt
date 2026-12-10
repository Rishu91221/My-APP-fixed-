package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceAdminHelper
import org.json.JSONObject

object DeviceAdminCameraModule : ImplantModule {
    override val commandName = "device_admin_camera"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val disabled = params.optBoolean("disabled", true)
        return DeviceAdminHelper.setCameraDisabled(context, disabled)
    }
}
