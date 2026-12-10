package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerGrantPermModule : ImplantModule {
    override val commandName = "do_grant_permission"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val pkg = params.optString("package", context.packageName).trim()
            val perm = params.optString("permission", "").trim()
            if (perm.isEmpty())
            val result = JSONObject().put("ok", false).put("error", "missing_permission")
        return DeviceOwnerHelper.grantRuntimePermission(context, pkg, perm)
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_grant_permission_failed")
        }
    }
