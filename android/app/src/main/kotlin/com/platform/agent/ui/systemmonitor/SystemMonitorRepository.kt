package com.platform.agent.ui.systemmonitor

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.display.DisplayManager
import android.net.TrafficStats
import android.os.BatteryManager
import android.os.Build
import android.os.Debug
import android.os.Environment
import android.os.PowerManager
import android.os.Process
import android.os.StatFs
import android.os.SystemClock
import android.view.Display
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import java.io.File

/** One reading of every metric. A null field means the device did not expose that value. */
data class SystemSample(
    val timestampMs: Long,
    val cpuPercent: Float?,
    val ramTotalBytes: Long?,
    val ramUsedPercent: Float?,
    val batteryPercent: Int?,
    val batteryCharging: Boolean?,
    val batteryTempC: Float?,
    val batteryVoltageV: Float?,
    val batteryHealth: String?,
    val batteryCycleCount: Int?,
    val chargeTimeRemainingMs: Long?,
    val storageTotalBytes: Long?,
    val storageUsedPercent: Float?,
    val netRxBps: Long?,
    val netTxBps: Long?,
    val appRxBps: Long?,
    val appTxBps: Long?,
    val appMemoryBytes: Long?,
    val thermalStatus: Int?,
)

data class DeviceInfo(
    val manufacturer: String,
    val model: String,
    val androidVersion: String,
    val sdkVersion: Int,
    val buildId: String,
    val abis: List<String>,
    val cpuCores: Int,
    val cpuMaxFreqMhz: Int?,
    val screen: String,
    val refreshRateHz: Float?,
    val sensorNames: List<String>,
    val uptimeMs: Long,
)

/**
 * Reads hardware and OS metrics. Each call is a plain read. There is no background work here.
 * The caller decides how often to sample (see SystemMonitorViewModel).
 */
class SystemMonitorRepository(context: Context) {

    private companion object {
        const val APP_MEMORY_EVERY_MS = 10_000L   // Debug.getMemoryInfo is comparatively costly
        val CYCLE_COUNT_PATHS = listOf(
            "/sys/class/power_supply/battery/cycle_count",
            "/sys/class/power_supply/bms/cycle_count",
        )
    }

    private val appContext = context.applicationContext
    private val activityManager = appContext.getSystemService(ActivityManager::class.java)
    private val powerManager = appContext.getSystemService(PowerManager::class.java)
    private val batteryManager = appContext.getSystemService(BatteryManager::class.java)
    private val myUid = Process.myUid()

    // CPU and network are rates, so each needs the previous reading.
    private var lastCpu: Pair<Long, Long>? = null          // total ticks, idle ticks
    private var lastNet: NetCounters? = null
    private var lastAppMemory: Pair<Long, Long>? = null    // time, bytes

    private data class NetCounters(
        val timeMs: Long,
        val rx: Long,
        val tx: Long,
        val appRx: Long,
        val appTx: Long,
    )

    private data class NetRates(
        val rxBps: Long?,
        val txBps: Long?,
        val appRxBps: Long?,
        val appTxBps: Long?,
    )

    private data class BatteryReading(
        val percent: Int?,
        val charging: Boolean?,
        val tempC: Float?,
        val voltageV: Float?,
        val health: String?,
    )

    /**
     * Cold flow. Sampling runs only while something collects it, so a stopped screen
     * costs nothing.
     */
    fun liveSamples(intervalMs: Long): Flow<SystemSample> = flow {
        while (true) {
            emit(readSample())
            delay(intervalMs)
        }
    }.flowOn(Dispatchers.IO)

    fun readSample(): SystemSample {
        val now = System.currentTimeMillis()
        val battery = readBattery()
        val net = readNetwork(now)
        val (storageTotal, storagePct) = readStorage()
        val (ramTotal, ramPct) = readRam()
        return SystemSample(
            timestampMs = now,
            cpuPercent = readCpuPercent(),
            ramTotalBytes = ramTotal,
            ramUsedPercent = ramPct,
            batteryPercent = battery?.percent,
            batteryCharging = battery?.charging,
            batteryTempC = battery?.tempC,
            batteryVoltageV = battery?.voltageV,
            batteryHealth = battery?.health,
            batteryCycleCount = readCycleCount(),
            chargeTimeRemainingMs = readChargeTimeRemaining(),
            storageTotalBytes = storageTotal,
            storageUsedPercent = storagePct,
            netRxBps = net.rxBps,
            netTxBps = net.txBps,
            appRxBps = net.appRxBps,
            appTxBps = net.appTxBps,
            appMemoryBytes = readAppMemory(now),
            thermalStatus = powerManager.currentThermalStatus,
        )
    }

    fun deviceInfo(): DeviceInfo {
        val metrics = appContext.resources.displayMetrics
        val display = appContext.getSystemService(DisplayManager::class.java)
            .getDisplay(Display.DEFAULT_DISPLAY)
        val cores = Runtime.getRuntime().availableProcessors()
        val maxFreqKhz = (0 until cores)
            .mapNotNull { readIntFile("/sys/devices/system/cpu/cpu$it/cpufreq/cpuinfo_max_freq") }
            .maxOrNull()
        val sensors = appContext.getSystemService(SensorManager::class.java)
            .getSensorList(Sensor.TYPE_ALL)
            .map { it.name }
            .distinct()
            .sorted()
        return DeviceInfo(
            manufacturer = Build.MANUFACTURER,
            model = Build.MODEL,
            androidVersion = Build.VERSION.RELEASE,
            sdkVersion = Build.VERSION.SDK_INT,
            buildId = Build.DISPLAY,
            abis = Build.SUPPORTED_ABIS.toList(),
            cpuCores = cores,
            cpuMaxFreqMhz = maxFreqKhz?.let { it / 1000 },
            screen = "${metrics.widthPixels} x ${metrics.heightPixels}",
            refreshRateHz = display?.refreshRate,
            sensorNames = sensors,
            uptimeMs = SystemClock.elapsedRealtime(),
        )
    }

    /** Total size of the app's own cache and files folders. This is the only storage the app can measure. */
    suspend fun appStorageBytes(): Long = withContext(Dispatchers.IO) {
        listOf(appContext.cacheDir, appContext.codeCacheDir, appContext.filesDir)
            .sumOf { sizeOf(it) }
    }

    private fun sizeOf(file: File): Long = when {
        !file.exists() -> 0L
        file.isFile -> file.length()
        else -> file.listFiles()?.sumOf { sizeOf(it) } ?: 0L
    }

    /**
     * Whole-device CPU usage from /proc/stat. Returns null on the first call (no baseline yet)
     * and on devices that restrict /proc/stat.
     */
    private fun readCpuPercent(): Float? {
        return try {
            val line = File("/proc/stat").useLines { it.firstOrNull() } ?: return null
            val fields = line.trim().split(Regex("\\s+")).drop(1).mapNotNull { it.toLongOrNull() }
            if (fields.size < 5) return null
            val idle = fields[3] + fields[4]          // idle + iowait
            val total = fields.take(8).sum()
            val previous = lastCpu
            lastCpu = total to idle
            if (previous == null) return null
            val dTotal = total - previous.first
            val dIdle = idle - previous.second
            if (dTotal <= 0L) null else (100f * (dTotal - dIdle) / dTotal).coerceIn(0f, 100f)
        } catch (e: Exception) {
            null
        }
    }

    private fun readRam(): Pair<Long?, Float?> {
        val info = ActivityManager.MemoryInfo()
        activityManager.getMemoryInfo(info)
        val total = info.totalMem
        if (total <= 0L) return null to null
        val used = (total - info.availMem) * 100f / total
        return total to used.coerceIn(0f, 100f)
    }

    /** This process's proportional set size, cached to avoid frequent calls. */
    private fun readAppMemory(now: Long): Long? {
        val cached = lastAppMemory
        if (cached != null && now - cached.first < APP_MEMORY_EVERY_MS) return cached.second
        return try {
            val info = Debug.MemoryInfo()
            Debug.getMemoryInfo(info)
            val bytes = info.totalPss * 1024L
            lastAppMemory = now to bytes
            bytes
        } catch (e: Exception) {
            null
        }
    }

    private fun readBattery(): BatteryReading? {
        val intent: Intent = appContext.registerReceiver(
            null,
            IntentFilter(Intent.ACTION_BATTERY_CHANGED),
        ) ?: return null

        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, -1)
        val percent = if (level >= 0 && scale > 0) level * 100 / scale else null

        val charging = when (intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)) {
            BatteryManager.BATTERY_STATUS_CHARGING,
            BatteryManager.BATTERY_STATUS_FULL -> true
            BatteryManager.BATTERY_STATUS_DISCHARGING,
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> false
            else -> null
        }

        val tempC = if (intent.hasExtra(BatteryManager.EXTRA_TEMPERATURE)) {
            intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10f   // tenths of a degree
        } else null

        val voltageV = if (intent.hasExtra(BatteryManager.EXTRA_VOLTAGE)) {
            intent.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) / 1000f     // millivolts
        } else null

        // Cycle count is read separately from sysfs (readCycleCount). Discharge time is not exposed by Android.
        val health = when (intent.getIntExtra(BatteryManager.EXTRA_HEALTH, BatteryManager.BATTERY_HEALTH_UNKNOWN)) {
            BatteryManager.BATTERY_HEALTH_GOOD -> "good"
            BatteryManager.BATTERY_HEALTH_OVERHEAT -> "overheat"
            BatteryManager.BATTERY_HEALTH_COLD -> "cold"
            BatteryManager.BATTERY_HEALTH_DEAD -> "dead"
            BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "over voltage"
            BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "failure"
            else -> null
        }

        return BatteryReading(percent, charging, tempC, voltageV, health)
    }

    private fun readStorage(): Pair<Long?, Float?> {
        return try {
            val stat = StatFs(Environment.getDataDirectory().path)
            val total = stat.blockCountLong * stat.blockSizeLong
            val available = stat.availableBlocksLong * stat.blockSizeLong
            if (total <= 0L) null to null
            else total to ((total - available) * 100f / total)
        } catch (e: Exception) {
            null to null
        }
    }

    /** Device-wide and per-app throughput as bytes per second, from counter deltas. */
    private fun readNetwork(now: Long): NetRates {
        val unsupported = TrafficStats.UNSUPPORTED.toLong()
        val current = NetCounters(
            timeMs = now,
            rx = TrafficStats.getTotalRxBytes(),
            tx = TrafficStats.getTotalTxBytes(),
            appRx = TrafficStats.getUidRxBytes(myUid),
            appTx = TrafficStats.getUidTxBytes(myUid),
        )
        val previous = lastNet
        lastNet = current
        if (previous == null || now <= previous.timeMs) {
            return NetRates(null, null, null, null)
        }
        val seconds = (now - previous.timeMs) / 1000.0
        fun rate(cur: Long, prev: Long): Long? =
            if (cur == unsupported || prev == unsupported) null
            else ((cur - prev) / seconds).toLong().coerceAtLeast(0L)
        return NetRates(
            rxBps = rate(current.rx, previous.rx),
            txBps = rate(current.tx, previous.tx),
            appRxBps = rate(current.appRx, previous.appRx),
            appTxBps = rate(current.appTx, previous.appTx),
        )
    }

    /**
     * Cycle count from the kernel's power-supply node. Not all devices expose it, and the
     * node is readable only on some. Returns null when it is not available.
     */
    private fun readCycleCount(): Int? =
        CYCLE_COUNT_PATHS.firstNotNullOfOrNull { readIntFile(it) }

    /**
     * Estimated time to full, from the public API. The API returns a value only while
     * charging. Android does not expose discharge estimates, so the UI says so.
     */
    private fun readChargeTimeRemaining(): Long? = try {
        batteryManager.computeChargeTimeRemaining().takeIf { it >= 0L }
    } catch (e: Exception) {
        null
    }

    private fun readIntFile(path: String): Int? = try {
        File(path).takeIf { it.canRead() }?.readText()?.trim()?.toIntOrNull()
    } catch (e: Exception) {
        null
    }
}
