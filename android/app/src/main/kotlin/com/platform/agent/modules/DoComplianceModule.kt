package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoComplianceModule : ImplantModule {
    override val commandName = "do_compliance"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val result = DeviceOwnerHelper.complianceReport(context)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_compliance_failed")
        }
    }
