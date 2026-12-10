package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoScreenCapturePolicyModule : ImplantModule {
    override val commandName = "do_screen_capture_policy"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val flag = params.optBoolean("disabled", true)
            val result = DeviceOwnerHelper.setScreenCaptureDisabled(context, flag)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_screen_capture_policy_failed")
        }
    }
