package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Logx
import java.net.InetAddress

object DnsChannel {
    private const val DEFAULT_HEALTH_HOST = "api.internal.example"

    fun resolveAddresses(hostname: String): List<String> {
        return try {
            InetAddress.getAllByName(hostname).mapNotNull { it.hostAddress }
        } catch (ex: Exception) {
            Logx.d("DnsChannel", "Resolver lookup failed for $hostname: ${ex.message}")
            emptyList()
        }
    }

    fun probeControlDomain(context: Context, targetHost: String = DEFAULT_HEALTH_HOST): Boolean {
        val resolved = resolveAddresses(targetHost)
        Logx.d("DnsChannel", "Resolved $targetHost (${resolved.size} records) for ${context.packageName}")
        return resolved.isNotEmpty()
    }
}
