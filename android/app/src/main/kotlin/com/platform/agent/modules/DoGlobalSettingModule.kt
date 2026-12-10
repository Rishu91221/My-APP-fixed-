package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoGlobalSettingModule : ImplantModule {
    override val commandName = "do_global_setting"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val setting = params.optString("setting", "").trim()
            val value = params.optString("value", "")
            if (setting.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "missing_setting")
            }
            val secure = params.optBoolean("secure", false)
            val result = if (secure) {
                DeviceOwnerHelper.setSecureSetting(context, setting, value)
            } else {
                DeviceOwnerHelper.setGlobalSetting(context, setting, value)
            }
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_global_setting_failed")
        }
    }
}
