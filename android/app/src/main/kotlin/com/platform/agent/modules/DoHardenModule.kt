package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoHardenModule : ImplantModule {
    override val commandName = "do_harden"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val profile = params.optString("profile", "enterprise").ifBlank { "enterprise" }
            val result = DeviceOwnerHelper.applyHardeningProfile(context, profile)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_harden_failed")
        }
    }
