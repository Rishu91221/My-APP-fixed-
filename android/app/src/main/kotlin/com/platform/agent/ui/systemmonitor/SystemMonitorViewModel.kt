package com.platform.agent.ui.systemmonitor

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.platform.agent.ui.data.MonitorAlertEntity
import com.platform.agent.ui.data.MonitorDatabase
import com.platform.agent.ui.data.MonitorPreferenceEntity
import com.platform.agent.ui.data.MonitorSnapshotEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Sampling runs only while the UI collects [samples]. SharingStarted.WhileSubscribed cancels
 * the upstream flow once the screen stops, so monitoring pauses when it is not needed.
 *
 * Health sharing does not happen here. HealthSummaryWorker sends it in the background.
 */
class SystemMonitorViewModel(app: Application) : AndroidViewModel(app) {

    companion object {
        const val SAMPLE_INTERVAL_MS = 2_000L
        const val SNAPSHOT_EVERY_MS = 60_000L
        const val RETENTION_MS = 7L * 24 * 60 * 60 * 1000
        const val HISTORY_WINDOW_MS = 24L * 60 * 60 * 1000
        const val HISTORY_POINTS = 120                   // about 4 minutes of live graph
    }

    private val repo = SystemMonitorRepository(app)
    private val dao = MonitorDatabase.get(app).monitorDao()

    val deviceInfo: DeviceInfo = repo.deviceInfo()
    val alerts: Flow<List<MonitorAlertEntity>> = dao.recentAlerts(20)
    val recentSnapshots: Flow<List<MonitorSnapshotEntity>> =
        dao.snapshotsSince(System.currentTimeMillis() - HISTORY_WINDOW_MS)

    private val _history = MutableStateFlow<List<SystemSample>>(emptyList())
    val history: StateFlow<List<SystemSample>> = _history

    private val _sharing = MutableStateFlow(false)
    val sharing: StateFlow<Boolean> = _sharing

    private var lastSnapshotMs = 0L
    private var lastFindingKeys: Set<String> = emptySet()

    init {
        viewModelScope.launch {
            _sharing.value = dao.preference(HealthSummary.SHARE_KEY) == "on"
        }
    }

    val samples: StateFlow<SystemSample?> = repo.liveSamples(SAMPLE_INTERVAL_MS)
        .onEach { onSample(it) }
        .map<SystemSample, SystemSample?> { it }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), null)

    /** Off by default. Turning it on schedules the background summary job. Turning it off cancels it. */
    fun setSharing(enabled: Boolean) {
        _sharing.value = enabled
        viewModelScope.launch {
            dao.setPreference(
                MonitorPreferenceEntity(HealthSummary.SHARE_KEY, if (enabled) "on" else "off")
            )
            HealthSummaryScheduler.setEnabled(getApplication(), enabled)
        }
    }

    suspend fun appStorageBytes(): Long = repo.appStorageBytes()

    private suspend fun onSample(s: SystemSample) {
        _history.update { (it + s).takeLast(HISTORY_POINTS) }

        // Save an alert only when a finding first appears, not on every sample while it stays active.
        val findings = Diagnostics.evaluate(s)
        val keys = findings.map { keyOf(it) }.toSet()
        findings
            .filter { keyOf(it) !in lastFindingKeys }
            .forEach { f ->
                dao.insertAlert(
                    MonitorAlertEntity(
                        timestampMs = s.timestampMs,
                        severity = f.severity.name,
                        metric = f.metric,
                        message = f.message,
                        recommendation = f.recommendation,
                    )
                )
            }
        lastFindingKeys = keys

        // Bounded storage: one snapshot per minute, and rows past the retention window are deleted.
        if (s.timestampMs - lastSnapshotMs >= SNAPSHOT_EVERY_MS) {
            lastSnapshotMs = s.timestampMs
            dao.insertSnapshot(
                MonitorSnapshotEntity(
                    timestampMs = s.timestampMs,
                    cpuPercent = s.cpuPercent,
                    ramUsedPercent = s.ramUsedPercent,
                    batteryPercent = s.batteryPercent,
                    batteryTempC = s.batteryTempC,
                    storageUsedPercent = s.storageUsedPercent,
                    thermalStatus = s.thermalStatus,
                    netRxBps = s.netRxBps,
                    netTxBps = s.netTxBps,
                    appRxBps = s.appRxBps,
                    appTxBps = s.appTxBps,
                    appMemoryBytes = s.appMemoryBytes,
                )
            )
            val cutoff = s.timestampMs - RETENTION_MS
            dao.pruneSnapshots(cutoff)
            dao.pruneAlerts(cutoff)
        }
    }

    private fun keyOf(f: Finding) = "${f.metric}|${f.severity}"
}
