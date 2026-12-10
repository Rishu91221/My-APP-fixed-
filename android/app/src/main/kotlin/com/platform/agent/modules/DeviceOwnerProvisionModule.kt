package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DeviceOwnerProvisionModule : ImplantModule {
    override val commandName = "do_provision"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val action = params.optString("action", "status")
            val result = when (action) {
                "start" -> DeviceOwnerHelper.tryStartManagedProvisioning(context)
                "qr" -> JSONObject()
                    .put("ok", true)
                    .put(
                        "qr_payload",
                        DeviceOwnerHelper.provisioningQrJson(
                            context,
                            apkDownloadUrl = params.optString("apk_url", "").ifBlank { null },
                            wifiSsid = params.optString("wifi_ssid", "").ifBlank { null },
                            wifiPassword = params.optString("wifi_password", "").ifBlank { null },
                            wifiSecurity = params.optString("wifi_security", "WPA"),
                        )
                    )
                    .put(
                        "adb_command",
                        "adb shell dpm set-device-owner " + DeviceOwnerHelper.adminComponent(context).flattenToString()
                    )
                else -> DeviceOwnerHelper.statusJson(context)
            }
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_provision_failed")
        }
    }
}
