package com.platform.agent.ui.systemmonitor

import org.json.JSONArray
import org.json.JSONObject

/** The only data that may leave the device for health reporting. */
object HealthSummary {

    const val SHARE_KEY = "share.health"

    /** Builds the payload from findings. It never includes raw readings. */
    fun payload(timestampMs: Long, findings: List<Finding>, device: DeviceInfo): String =
        JSONObject()
            .put("timestampMs", timestampMs)
            .put("grade", Diagnostics.grade(findings).name)
            .put("device", deviceName(device))
            .put("androidApi", device.sdkVersion)
            .put("warnings", JSONArray(findings.map { "${it.metric}:${it.severity}" }))
            .toString()

    /** The server accepts 1 to 80 printable characters, so strip control characters and clip. */
    private fun deviceName(device: DeviceInfo): String =
        "${device.manufacturer} ${device.model}"
            .filter { it >= ' ' && it != '\u007f' }
            .take(80)
            .ifBlank { "unknown device" }
}
