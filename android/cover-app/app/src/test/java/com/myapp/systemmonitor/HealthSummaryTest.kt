package com.myapp.systemmonitor

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class HealthSummaryTest {

    private val device = DeviceInfo(
        manufacturer = "Acme",
        model = "Phone 1",
        androidVersion = "15",
        sdkVersion = 35,
        buildId = "BUILD-123",
        abis = listOf("arm64-v8a"),
        cpuCores = 8,
        cpuMaxFreqMhz = 2800,
        screen = "1080 x 2400",
        refreshRateHz = 60f,
        sensorNames = listOf("Accelerometer"),
        uptimeMs = 3_600_000L,
    )

    private val findings = listOf(
        Finding(
            "CPU", Severity.CRITICAL,
            "CPU usage is 95%",
            "Close heavy apps.",
        ),
    )

    @Test
    fun payloadHasOnlyGradeDeviceAndWarningNames() {
        val json = JSONObject(HealthSummary.payload(1_700_000_000_000L, findings, device))

        assertEquals("CRITICAL", json.getString("grade"))
        assertEquals("Acme Phone 1", json.getString("device"))
        assertEquals(35, json.getInt("androidApi"))
        assertEquals("CPU:CRITICAL", json.getJSONArray("warnings").getString(0))
        assertEquals(1_700_000_000_000L, json.getLong("timestampMs"))
    }

    @Test
    fun payloadNeverContainsRawReadingsOrMessages() {
        val payload = HealthSummary.payload(0L, findings, device)

        // The finding message and recommendation contain readings. They must stay on the device.
        assertFalse(payload.contains("95%"))
        assertFalse(payload.contains("Close heavy apps"))
        assertFalse(payload.contains("BUILD-123"))
        assertFalse(payload.contains("Accelerometer"))
    }

    @Test
    fun healthyDeviceReportsGood() {
        val json = JSONObject(HealthSummary.payload(0L, emptyList(), device))
        assertEquals("GOOD", json.getString("grade"))
        assertEquals(0, json.getJSONArray("warnings").length())
    }
}
