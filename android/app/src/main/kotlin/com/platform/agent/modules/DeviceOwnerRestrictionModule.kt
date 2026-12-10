package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerRestrictionModule : ImplantModule {
    override val commandName = "do_restriction"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val key = params.optString("key", "").trim()
            if (key.isEmpty())
            val result = JSONObject().put("ok", false).put("error", "missing_key")
        val enable = params.optBoolean("enable", true)
        return DeviceOwnerHelper.setUserRestriction(context, key, enable)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_restriction_failed")
        }
    }
