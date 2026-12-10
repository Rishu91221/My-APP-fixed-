package com.platform.agent.modules

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object NetCapabilitiesModule : ImplantModule {
    override val commandName = "net_capabilities"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val network = cm.activeNetwork
                ?: return JSONObject().put("ok", true).put("active", false)
            val caps = cm.getNetworkCapabilities(network)
                ?: return JSONObject().put("ok", true).put("active", true).put("caps", JSONObject.NULL)
            val transports = JSONArray()
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) transports.put("wifi")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) transports.put("cellular")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) transports.put("ethernet")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) transports.put("vpn")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) transports.put("bluetooth")
            val capabilities = JSONArray()
            if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) capabilities.put("internet")
            if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) capabilities.put("validated")
            if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)) capabilities.put("not_metered")
            if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL)) capabilities.put("captive_portal")
            if (Build.VERSION.SDK_INT >= 29 && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)) {
                capabilities.put("not_vpn")
            }
            JSONObject()
                .put("ok", true)
                .put("active", true)
                .put("transports", transports)
                .put("capabilities", capabilities)
                .put("downstream_kbps", caps.linkDownstreamBandwidthKbps)
                .put("upstream_kbps", caps.linkUpstreamBandwidthKbps)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "net_capabilities_failed")
        }
    }
}
