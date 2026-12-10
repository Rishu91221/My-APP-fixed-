package com.myapp.systemmonitor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DiagnosticsTest {

    /** A sample where every reading is healthy. Tests change one field at a time. */
    private fun healthy() = SystemSample(
        timestampMs = 0L,
        cpuPercent = 10f,
        ramTotalBytes = 8L shl 30,
        ramUsedPercent = 40f,
        batteryPercent = 80,
        batteryCharging = false,
        batteryTempC = 30f,
        batteryVoltageV = 4.0f,
        batteryHealth = "good",
        batteryCycleCount = null,
        chargeTimeRemainingMs = null,
        storageTotalBytes = 128L shl 30,
        storageUsedPercent = 50f,
        netRxBps = 0L,
        netTxBps = 0L,
        appRxBps = 0L,
        appTxBps = 0L,
        appMemoryBytes = 100L shl 20,
        thermalStatus = 0,
    )

    @Test
    fun healthySampleHasNoFindings() {
        val findings = Diagnostics.evaluate(healthy())
        assertTrue(findings.isEmpty())
        assertEquals(HealthGrade.GOOD, Diagnostics.grade(findings))
    }

    @Test
    fun nullReadingsAreSkippedNotGuessed() {
        val sample = healthy().copy(
            cpuPercent = null,
            ramUsedPercent = null,
            storageUsedPercent = null,
            batteryPercent = null,
            batteryTempC = null,
            batteryHealth = null,
            thermalStatus = null,
        )
        assertTrue(Diagnostics.evaluate(sample).isEmpty())
    }

    @Test
    fun cpuWarningThenCritical() {
        val warn = Diagnostics.evaluate(healthy().copy(cpuPercent = 80f))
        assertEquals(Severity.WARNING, warn.single().severity)
        assertEquals(HealthGrade.ATTENTION, Diagnostics.grade(warn))

        val crit = Diagnostics.evaluate(healthy().copy(cpuPercent = 95f))
        assertEquals(Severity.CRITICAL, crit.single().severity)
        assertEquals(HealthGrade.CRITICAL, Diagnostics.grade(crit))
    }

    @Test
    fun lowStorageUsesFreeNotUsed() {
        // 90% used means 10% free: a warning, but not critical.
        val f = Diagnostics.evaluate(healthy().copy(storageUsedPercent = 90f))
        assertEquals(Severity.WARNING, f.single().severity)

        val crit = Diagnostics.evaluate(healthy().copy(storageUsedPercent = 98f))
        assertEquals(Severity.CRITICAL, crit.single().severity)
    }

    @Test
    fun lowBatteryWarnsOnlyWhenNotCharging() {
        val low = healthy().copy(batteryPercent = 10, batteryCharging = false)
        assertEquals("Battery", Diagnostics.evaluate(low).single().metric)

        val charging = healthy().copy(batteryPercent = 10, batteryCharging = true)
        assertTrue(Diagnostics.evaluate(charging).isEmpty())
    }

    @Test
    fun batteryTemperatureThresholds() {
        val warm = Diagnostics.evaluate(healthy().copy(batteryTempC = 42f))
        assertEquals(Severity.WARNING, warm.single().severity)

        val hot = Diagnostics.evaluate(healthy().copy(batteryTempC = 46f))
        assertEquals(Severity.CRITICAL, hot.single().severity)
    }

    @Test
    fun badBatteryHealthReportedByOs() {
        val f = Diagnostics.evaluate(healthy().copy(batteryHealth = "dead"))
        assertEquals(Severity.CRITICAL, f.single().severity)
        assertEquals("good", healthy().batteryHealth)
    }

    @Test
    fun thermalStatusThresholds() {
        assertTrue(Diagnostics.evaluate(healthy().copy(thermalStatus = 1)).isEmpty())
        assertEquals(Severity.WARNING, Diagnostics.evaluate(healthy().copy(thermalStatus = 2)).single().severity)
        assertEquals(Severity.CRITICAL, Diagnostics.evaluate(healthy().copy(thermalStatus = 4)).single().severity)
    }

    @Test
    fun gradeIsCriticalIfAnyFindingIsCritical() {
        val mixed = Diagnostics.evaluate(
            healthy().copy(cpuPercent = 80f, ramUsedPercent = 95f),
        )
        assertEquals(HealthGrade.CRITICAL, Diagnostics.grade(mixed))
    }
}
