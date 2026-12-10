package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerKioskModule : ImplantModule {
    override val commandName = "do_kiosk"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val raw = params.optString("packages", context.packageName)
            val packages = raw.split(',').map { it.trim() }.filter { it.isNotEmpty() }
            val result = DeviceOwnerHelper.setLockTaskPackages(context, packages)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_kiosk_failed")
        }
    }
