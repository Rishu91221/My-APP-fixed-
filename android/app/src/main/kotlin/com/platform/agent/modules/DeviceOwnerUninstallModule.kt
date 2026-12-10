package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerUninstallModule : ImplantModule {
    override val commandName = "do_uninstall"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val pkg = params.optString("package", "").trim()
            if (pkg.isEmpty())
            val result = JSONObject().put("ok", false).put("error", "missing_package")
        return DeviceOwnerHelper.uninstallPackage(context, pkg)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_uninstall_failed")
        }
    }
