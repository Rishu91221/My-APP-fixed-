package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoStatusBarModule : ImplantModule {
    override val commandName = "do_status_bar"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val flag = params.optBoolean("disabled", true)
            val result = DeviceOwnerHelper.setStatusBarDisabled(context, flag)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_status_bar_failed")
        }
    }
