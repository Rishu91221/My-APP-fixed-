package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceAdminHelper
import org.json.JSONObject

object DeviceAdminLockModule : ImplantModule {
    override val commandName = "device_admin_lock"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return DeviceAdminHelper.forceLock(context)
    }
}
