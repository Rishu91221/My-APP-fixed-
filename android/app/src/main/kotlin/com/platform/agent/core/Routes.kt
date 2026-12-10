package com.platform.agent.core

import android.content.Context

object Routes {
    fun base(context: Context): String = ConfigStore.getServerUrl(context)

    fun handshake(context: Context): String = "${base(context)}/api/v1/handshake"
    fun poll(context: Context): String = "${base(context)}/api/v1/poll"
    fun chunkUpload(context: Context): String = "${base(context)}/api/v1/upload/chunk"
    fun attestation(context: Context): String = "${base(context)}/api/v1/attestation/verify"
    fun telemetry(context: Context): String = "${base(context)}/api/v1/telemetry"

    fun websocket(context: Context): String {
        val baseUrl = base(context)
        val wsSchemeBase = when {
            baseUrl.startsWith("https://") -> "wss://" + baseUrl.removePrefix("https://")
            baseUrl.startsWith("http://") -> "ws://" + baseUrl.removePrefix("http://")
            else -> "wss://$baseUrl"
        }
        return "$wsSchemeBase/api/v1/ws/device"
    }
}
