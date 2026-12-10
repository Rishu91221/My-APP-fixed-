package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceAdminHelper
import org.json.JSONObject

/**
 * Opens the system Device Admin activation dialog on the device.
 * User must tap Activate — cannot be silent from a normal app.
 */
object DeviceAdminEnableModule : ImplantModule {
    override val commandName = "device_admin_enable"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        if (DeviceAdminHelper.isAdminActive(context)) {
            return JSONObject()
                .put("ok", true)
                .put("already_active", true)
                .put("device_admin_active", true)
        }
        val explanation = params.optString("explanation", "").ifBlank { null }
        val launched = DeviceAdminHelper.requestActivation(context, explanation)
        return JSONObject()
            .put("ok", launched)
            .put("activation_ui_launched", launched)
            .put("device_admin_active", DeviceAdminHelper.isAdminActive(context))
            .put(
                "hint",
                if (launched) "User must tap Activate on the device screen."
                else "Failed to open activation UI"
            )
    }
}
