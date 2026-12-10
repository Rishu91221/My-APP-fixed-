package com.platform.agent.ui.systemmonitor

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.os.Bundle
import android.os.PowerManager
import android.text.format.DateFormat
import android.util.AttributeSet
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.platform.agent.ui.data.MonitorAlertEntity
import com.platform.agent.ui.data.MonitorSnapshotEntity
import kotlinx.coroutines.launch
import java.util.Date

private enum class MonitorTab(val label: String) {
    OVERVIEW("Overview"),
    PERFORMANCE("Performance"),
    BATTERY("Battery"),
    STORAGE("Storage"),
    NETWORK("Network"),
    DEVICE("Device"),
    DIAGNOSTICS("Diagnostics"),
}

/**
 * One activity with a tab per monitor section. Each tab is a separate scrolling panel,
 * so every section has its own page. All tabs share one ViewModel and one sampling flow.
 */
class SystemMonitorActivity : AppCompatActivity() {

    private val vm: SystemMonitorViewModel by viewModels()

    private val panels = mutableMapOf<MonitorTab, View>()
    private val tabButtons = mutableMapOf<MonitorTab, Button>()

    private lateinit var overviewText: TextView
    private lateinit var performanceText: TextView
    private lateinit var historyText: TextView
    private lateinit var cpuGraph: SparklineView
    private lateinit var ramGraph: SparklineView
    private lateinit var batteryText: TextView
    private lateinit var storageText: TextView
    private lateinit var networkText: TextView
    private lateinit var deviceText: TextView
    private lateinit var findingsText: TextView
    private lateinit var alertsText: TextView
    private lateinit var sharing: SwitchCompat

    private var lastSample: SystemSample? = null
    private var appStorageText = "App storage: measuring..."

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(buildUi())
        selectTab(MonitorTab.OVERVIEW)

        deviceText.text = describeDevice(vm.deviceInfo)

        lifecycleScope.launch {
            val bytes = vm.appStorageBytes()
            appStorageText = "App storage: ${mb(bytes)}"
            lastSample?.let { renderStorage(it) }
        }

        // Each collector runs only while the activity is STARTED, so leaving the screen stops sampling.
        collectWhileStarted {
            vm.samples.collect { s ->
                if (s != null) {
                    lastSample = s
                    renderLive(s)
                }
            }
        }
        collectWhileStarted {
            vm.history.collect { h ->
                cpuGraph.values = h.mapNotNull { it.cpuPercent }
                ramGraph.values = h.mapNotNull { it.ramUsedPercent }
            }
        }
        collectWhileStarted { vm.recentSnapshots.collect { renderHistory(it) } }
        collectWhileStarted { vm.alerts.collect { alertsText.text = formatAlerts(it) } }
        collectWhileStarted {
            vm.sharing.collect { on ->
                if (sharing.isChecked != on) sharing.isChecked = on
            }
        }
        sharing.setOnCheckedChangeListener { _, on -> if (on != vm.sharing.value) vm.setSharing(on) }
    }

    private fun collectWhileStarted(block: suspend () -> Unit) {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { block() }
        }
    }

    // ---------- Rendering ----------

    private fun renderLive(s: SystemSample) {
        val findings = Diagnostics.evaluate(s)
        renderOverview(s, findings)
        renderPerformance(s)
        renderBattery(s)
        renderStorage(s)
        renderNetwork(s)
        renderDiagnostics(findings)
    }

    private fun renderOverview(s: SystemSample, findings: List<Finding>) {
        overviewText.text = buildString {
            appendLine("Health: ${Diagnostics.grade(findings).label}")
            appendLine("CPU: ${pct(s.cpuPercent)}")
            appendLine("RAM: ${pct(s.ramUsedPercent)}")
            appendLine("Battery: ${s.batteryPercent?.let { "$it%" } ?: "unavailable"}")
            appendLine("Thermal: ${thermalLabel(s.thermalStatus)}")
            append("Network: ${bps(s.netRxBps)} down / ${bps(s.netTxBps)} up")
        }
    }

    private fun renderPerformance(s: SystemSample) {
        performanceText.text = buildString {
            appendLine("CPU: ${pct(s.cpuPercent)}")
            appendLine("RAM: ${pct(s.ramUsedPercent)}" + (s.ramTotalBytes?.let { " of ${gb(it)}" } ?: ""))
            append("This app's memory: ${s.appMemoryBytes?.let { mb(it) } ?: "unavailable"}")
        }
    }

    private fun renderBattery(s: SystemSample) {
        batteryText.text = buildString {
            appendLine(
                "Level: ${s.batteryPercent?.let { "$it%" } ?: "unavailable"}" + when (s.batteryCharging) {
                    true -> " (charging)"
                    false -> " (on battery)"
                    null -> ""
                }
            )
            appendLine("Temperature: ${s.batteryTempC?.let { "%.1f °C".format(it) } ?: "unavailable"}")
            appendLine("Voltage: ${s.batteryVoltageV?.let { "%.2f V".format(it) } ?: "unavailable"}")
            appendLine("Health: ${s.batteryHealth ?: "not reported by this device"}")
            appendLine("Cycle count: ${s.batteryCycleCount ?: "not exposed by this device"}")
            append("Time to full: ${timeToFull(s)}")
        }
    }

    private fun renderStorage(s: SystemSample) {
        storageText.text = buildString {
            append("Device: ${pct(s.storageUsedPercent)} used")
            appendLine(s.storageTotalBytes?.let { " of ${gb(it)}" } ?: "")
            append(appStorageText)
        }
    }

    private fun renderNetwork(s: SystemSample) {
        networkText.text = buildString {
            appendLine("Device: ${bps(s.netRxBps)} down / ${bps(s.netTxBps)} up")
            append("This app: ${bps(s.appRxBps)} down / ${bps(s.appTxBps)} up")
        }
    }

    private fun renderDiagnostics(findings: List<Finding>) {
        findingsText.text = if (findings.isEmpty()) {
            "No warnings right now."
        } else {
            findings.joinToString("\n\n") { "[${it.severity}] ${it.message}\n${it.recommendation}" }
        }
    }

    private fun renderHistory(list: List<MonitorSnapshotEntity>) {
        historyText.text = if (list.isEmpty()) {
            "No saved history yet. One point is saved per minute while the app is running with this screen open."
        } else {
            list.takeLast(30).reversed().joinToString("\n") { snap ->
                "${fmtTime(snap.timestampMs)}  CPU ${pct(snap.cpuPercent)}  RAM ${pct(snap.ramUsedPercent)}  " +
                    "Temp ${snap.batteryTempC?.let { "%.1f°C".format(it) } ?: "n/a"}  " +
                    "Thermal ${thermalLabel(snap.thermalStatus)}"
            }
        }
    }

    private fun renderAlerts(list: List<MonitorAlertEntity>): String =
        if (list.isEmpty()) "No saved alerts yet."
        else list.joinToString("\n") { "${fmtTime(it.timestampMs)}  ${it.severity}  ${it.metric}: ${it.message}" }

    private fun formatAlerts(list: List<MonitorAlertEntity>): String = renderAlerts(list)

    private fun timeToFull(s: SystemSample): String = when {
        s.batteryCharging == true && s.chargeTimeRemainingMs != null ->
            "${s.chargeTimeRemainingMs / 60_000} min"
        s.batteryCharging == false ->
            "not available on battery (Android does not expose discharge estimates)"
        else -> "unavailable"
    }

    private fun describeDevice(d: DeviceInfo): String = listOf(
        "Device: ${d.manufacturer} ${d.model}",
        "Android ${d.androidVersion} (API ${d.sdkVersion})",
        "Build: ${d.buildId}",
        "ABIs: ${d.abis.joinToString()}",
        "CPU: ${d.cpuCores} cores" + (d.cpuMaxFreqMhz?.let { ", up to $it MHz" } ?: ", frequency not exposed"),
        "Screen: ${d.screen}" + (d.refreshRateHz?.let { " @ ${"%.0f".format(it)} Hz" } ?: ""),
        "Sensors: ${d.sensorNames.size} available" +
            if (d.sensorNames.isEmpty()) "" else " (${d.sensorNames.take(5).joinToString()}…)",
        "Uptime: ${durationLabel(d.uptimeMs)}",
    ).joinToString("\n")

    // ---------- Layout ----------

    private fun selectTab(tab: MonitorTab) {
        panels.forEach { (t, view) -> view.visibility = if (t == tab) View.VISIBLE else View.GONE }
        tabButtons.forEach { (t, button) -> button.isSelected = t == tab }
    }

    private fun buildUi(): LinearLayout {
        overviewText = body()
        performanceText = body()
        historyText = body()
        batteryText = body()
        storageText = body()
        networkText = body()
        deviceText = body()
        findingsText = body()
        alertsText = body()
        cpuGraph = SparklineView(this).apply { minimumHeight = 220 }
        ramGraph = SparklineView(this).apply { minimumHeight = 220 }
        sharing = SwitchCompat(this).apply { text = "Share a health summary in the background" }

        panels[MonitorTab.OVERVIEW] = panel(overviewText)
        panels[MonitorTab.PERFORMANCE] = panel(
            heading("CPU"), cpuGraph,
            heading("Memory"), ramGraph,
            performanceText,
            heading("Last 24 hours"), historyText,
        )
        panels[MonitorTab.BATTERY] = panel(batteryText)
        panels[MonitorTab.STORAGE] = panel(storageText)
        panels[MonitorTab.NETWORK] = panel(networkText)
        panels[MonitorTab.DEVICE] = panel(deviceText)
        panels[MonitorTab.DIAGNOSTICS] = panel(
            heading("Warnings"), findingsText,
            heading("Recent alerts"), alertsText,
            heading("Sharing"), sharing,
            body().apply {
                text = "Off by default. When on, the app sends only a health grade, device model, " +
                    "and warning names, at most every 6 hours, and only on a network connection. " +
                    "Raw readings never leave the device."
            },
        )

        val tabBar = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        MonitorTab.entries.forEach { tab ->
            val button = Button(this).apply {
                text = tab.label
                setOnClickListener { selectTab(tab) }
            }
            tabButtons[tab] = button
            tabBar.addView(button)
        }

        val content = FrameLayout(this)
        panels.values.forEach { content.addView(it, FrameLayout.LayoutParams(-1, -1)) }

        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(TextView(this@SystemMonitorActivity).apply {
                text = "System Monitor"
                textSize = 24f
                setPadding(48, 48, 48, 16)
            })
            addView(HorizontalScrollView(this@SystemMonitorActivity).apply { addView(tabBar) })
            addView(content, LinearLayout.LayoutParams(-1, 0, 1f))
        }
    }

    private fun body(): TextView = TextView(this).apply {
        textSize = 15f
        setPadding(0, 16, 0, 16)
    }

    private fun heading(title: String): TextView = TextView(this).apply {
        text = title
        textSize = 18f
        setPadding(0, 32, 0, 8)
    }

    private fun panel(vararg views: View): ScrollView = ScrollView(this).apply {
        addView(LinearLayout(this@SystemMonitorActivity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 16, 48, 48)
            views.forEach { addView(it) }
        })
    }

    // ---------- Formatting ----------

    private fun pct(v: Float?) = v?.let { "%.0f%%".format(it) } ?: "unavailable"
    private fun gb(bytes: Long) = "%.1f GB".format(bytes / 1_073_741_824.0)
    private fun mb(bytes: Long) = "%.0f MB".format(bytes / 1_048_576.0)
    private fun bps(v: Long?) = v?.let {
        when {
            it >= 1_000_000 -> "%.1f MB/s".format(it / 1_000_000.0)
            it >= 1_000 -> "%.0f KB/s".format(it / 1_000.0)
            else -> "$it B/s"
        }
    } ?: "unavailable"

    private fun thermalLabel(status: Int?) = when (status) {
        null -> "unavailable"
        PowerManager.THERMAL_STATUS_NONE -> "none"
        PowerManager.THERMAL_STATUS_LIGHT -> "light"
        PowerManager.THERMAL_STATUS_MODERATE -> "moderate"
        PowerManager.THERMAL_STATUS_SEVERE -> "severe"
        PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
        PowerManager.THERMAL_STATUS_EMERGENCY -> "emergency"
        PowerManager.THERMAL_STATUS_SHUTDOWN -> "shutdown"
        else -> "status $status"
    }

    private fun fmtTime(ms: Long): String = DateFormat.format("dd MMM HH:mm", Date(ms)).toString()

    private fun durationLabel(ms: Long): String {
        val totalMinutes = ms / 60_000
        return "${totalMinutes / 1440}d ${(totalMinutes % 1440) / 60}h ${totalMinutes % 60}m"
    }
}

/** Line graph for 0–100 percentage values, drawn natively with no chart library. */
class SparklineView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : View(context, attrs) {

    var values: List<Float> = emptyList()
        set(value) {
            field = value
            invalidate()
        }

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 4f
        color = Color.parseColor("#4FC3F7")
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (values.size < 2) return
        val w = width.toFloat()
        val h = height.toFloat()
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = w * i / (values.size - 1)
            val y = h - (v.coerceIn(0f, 100f) / 100f) * h
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        canvas.drawPath(path, paint)
    }
}
