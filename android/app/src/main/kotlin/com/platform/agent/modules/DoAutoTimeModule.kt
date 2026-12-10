package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoAutoTimeModule : ImplantModule {
    override val commandName = "do_auto_time"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val required = params.optBoolean("required", true)
            val result = DeviceOwnerHelper.setAutoTimeRequired(context, required)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_auto_time_failed")
        }
    }
