package com.platform.agent.modules

import android.content.Context
import android.net.wifi.WifiConfiguration
import android.net.wifi.WifiManager
import android.os.Build
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoWifiConfigModule : ImplantModule {
    override val commandName = "do_wifi_config"
    override val sensitive = true

    @Suppress("DEPRECATION")
    override fun execute(context: Context, params: JSONObject): JSONObject {
        if (!DeviceOwnerHelper.isDeviceOwner(context)) {
            return JSONObject().put("ok", false).put("error", "not_device_owner")
        }
        val ssid = params.optString("ssid", "").trim()
        if (ssid.isEmpty()) return JSONObject().put("ok", false).put("error", "missing_ssid")
        val password = params.optString("password", "")
        val security = params.optString("security", "wpa").lowercase()
        return try {
            val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val conf = WifiConfiguration()
            conf.SSID = "\"" + ssid + "\""
            when {
                security == "open" || password.isEmpty() -> {
                    conf.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE)
                }
                else -> {
                    conf.preSharedKey = "\"" + password + "\""
                    conf.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.WPA_PSK)
                }
            }
            val netId = wm.addNetwork(conf)
            if (netId == -1) {
                return JSONObject().put("ok", false).put("error", "add_network_failed")
            }
            val enable = params.optBoolean("enable", true)
            if (enable) {
                wm.disconnect()
                wm.enableNetwork(netId, true)
                wm.reconnect()
            }
            JSONObject().put("ok", true).put("network_id", netId).put("ssid", ssid)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "wifi_config_failed")
        }
    }
}
