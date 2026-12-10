package com.platform.agent.modules

import android.content.Context
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.NetworkCapabilities
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.net.InetAddress

object NetworkModule : ImplantModule {
    override val commandName = "network"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return JSONObject().put("ok", false).put("error", "connectivity_manager_unavailable")

        val active = cm.activeNetwork
        val caps: NetworkCapabilities? = active?.let { cm.getNetworkCapabilities(it) }
        val props: LinkProperties? = active?.let { cm.getLinkProperties(it) }

        val transports = JSONArray()
        if (caps != null) {
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) transports.put("wifi")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) transports.put("cellular")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) transports.put("ethernet")
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) transports.put("vpn")
        }

        val dnsServers = JSONArray()
        val ipAddresses = JSONArray()
        if (props != null) {
            props.dnsServers.forEach { addr: InetAddress ->
                addr.hostAddress?.let { dnsServers.put(it) }
            }
            props.linkAddresses.forEach { la ->
                la.address.hostAddress?.let { ipAddresses.put(it) }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("connected", active != null && caps != null)
            .put("interface_name", props?.interfaceName ?: "")
            .put("transports", transports)
            .put("validated", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
            .put("internet", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true)
            .put("not_metered", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) == true)
            .put("link_down_kbps", caps?.linkDownstreamBandwidthKbps ?: -1)
            .put("link_up_kbps", caps?.linkUpstreamBandwidthKbps ?: -1)
            .put("signal_strength_dbm", if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                caps?.signalStrength ?: Int.MIN_VALUE
            } else {
                Int.MIN_VALUE
            })
            .put("ip_addresses", ipAddresses)
            .put("dns_servers", dnsServers)
    }
}
