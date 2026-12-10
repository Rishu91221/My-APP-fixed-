package com.platform.agent.ui.systemmonitor

enum class Severity { WARNING, CRITICAL }

data class Finding(
    val metric: String,
    val severity: Severity,
    val message: String,
    val recommendation: String,
)

enum class HealthGrade(val label: String) {
    GOOD("Good"),
    ATTENTION("Needs attention"),
    CRITICAL("Critical"),
}

/**
 * Turns one sample into findings. Null readings are skipped, never guessed.
 * Thresholds are plain constants so they are easy to tune.
 */
object Diagnostics {

    const val CPU_WARN = 75f
    const val CPU_CRIT = 90f
    const val RAM_WARN = 80f
    const val RAM_CRIT = 92f
    const val STORAGE_FREE_WARN = 15f   // percent free
    const val STORAGE_FREE_CRIT = 5f
    const val BATTERY_LOW = 15
    const val BATTERY_TEMP_WARN = 40f
    const val BATTERY_TEMP_CRIT = 45f
    const val THERMAL_WARN = 2          // MODERATE
    const val THERMAL_CRIT = 4          // CRITICAL

    fun evaluate(s: SystemSample): List<Finding> {
        val out = mutableListOf<Finding>()

        s.cpuPercent?.let {
            when {
                it >= CPU_CRIT -> out += Finding(
                    "CPU", Severity.CRITICAL,
                    "CPU usage is ${it.toInt()}%",
                    "Close heavy apps. If this persists, check which app is using the processor.",
                )
                it >= CPU_WARN -> out += Finding(
                    "CPU", Severity.WARNING,
                    "CPU usage is ${it.toInt()}%",
                    "Sustained high CPU drains the battery and heats the device.",
                )
            }
        }

        s.ramUsedPercent?.let {
            when {
                it >= RAM_CRIT -> out += Finding(
                    "RAM", Severity.CRITICAL,
                    "Memory use is ${it.toInt()}%",
                    "Close background apps. The system may start killing processes.",
                )
                it >= RAM_WARN -> out += Finding(
                    "RAM", Severity.WARNING,
                    "Memory use is ${it.toInt()}%",
                    "Consider closing apps you are not using.",
                )
            }
        }

        s.storageUsedPercent?.let { used ->
            val free = 100f - used
            when {
                free <= STORAGE_FREE_CRIT -> out += Finding(
                    "Storage", Severity.CRITICAL,
                    "Only ${free.toInt()}% storage free",
                    "Delete large files or clear caches. Apps may fail to save data.",
                )
                free <= STORAGE_FREE_WARN -> out += Finding(
                    "Storage", Severity.WARNING,
                    "Low storage: ${free.toInt()}% free",
                    "Review downloads, media, and app caches.",
                )
            }
        }

        s.batteryPercent?.let { pct ->
            if (pct <= BATTERY_LOW && s.batteryCharging != true) {
                out += Finding(
                    "Battery", Severity.WARNING,
                    "Battery at $pct%",
                    "Connect a charger or turn on battery saver.",
                )
            }
        }

        s.batteryTempC?.let {
            when {
                it >= BATTERY_TEMP_CRIT -> out += Finding(
                    "Battery temperature", Severity.CRITICAL,
                    "Battery is ${"%.1f".format(it)} °C",
                    "Stop charging and let the device cool. Remove the case if possible.",
                )
                it >= BATTERY_TEMP_WARN -> out += Finding(
                    "Battery temperature", Severity.WARNING,
                    "Battery is ${"%.1f".format(it)} °C",
                    "Avoid heavy use while charging. Check the charger.",
                )
            }
        }

        when (s.batteryHealth) {
            "overheat", "cold" -> out += Finding(
                "Battery health", Severity.WARNING,
                "Battery reports ${s.batteryHealth}",
                "Let the battery return to normal temperature. Watch for repeat reports.",
            )
            "dead", "over voltage", "failure" -> out += Finding(
                "Battery health", Severity.CRITICAL,
                "Battery reports ${s.batteryHealth}",
                "Stop using a charger that may be faulty. Have the battery checked by a service centre.",
            )
        }

        s.thermalStatus?.let {
            when {
                it >= THERMAL_CRIT -> out += Finding(
                    "Thermal", Severity.CRITICAL,
                    "Device is critically hot (status $it)",
                    "Stop demanding tasks now. The system is throttling performance.",
                )
                it >= THERMAL_WARN -> out += Finding(
                    "Thermal", Severity.WARNING,
                    "Device is warm (status $it)",
                    "Performance may be reduced. Pause games or heavy apps briefly.",
                )
            }
        }

        return out
    }

    fun grade(findings: List<Finding>): HealthGrade = when {
        findings.any { it.severity == Severity.CRITICAL } -> HealthGrade.CRITICAL
        findings.isNotEmpty() -> HealthGrade.ATTENTION
        else -> HealthGrade.GOOD
    }
}
