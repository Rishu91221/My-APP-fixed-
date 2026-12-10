package com.platform.agent.ui.systemmonitor

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.ListenableWorker.Result
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.platform.agent.ui.backend.BackendSeams
import com.platform.agent.ui.backend.UploadRejected
import com.platform.agent.ui.data.MonitorDatabase
import kotlinx.coroutines.delay
import java.util.concurrent.TimeUnit

/**
 * Background health summary. It runs every 6 hours on a network connection, so it works
 * even when the monitor screen is closed. Two samples are taken so CPU and network
 * have a baseline.
 */
class HealthSummaryWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val dao = MonitorDatabase.get(applicationContext).monitorDao()
        if (dao.preference(HealthSummary.SHARE_KEY) != "on") return Result.success()
        if (!BackendSeams.isHealthConfigured) return Result.success()

        val repo = SystemMonitorRepository(applicationContext)
        repo.readSample()      // first reading sets the CPU and network baselines
        delay(2_000L)
        val sample = repo.readSample()
        val findings = Diagnostics.evaluate(sample)
        val payload = HealthSummary.payload(sample.timestampMs, findings, repo.deviceInfo())

        val upload = BackendSeams.health.uploadHealthSummary(payload)
        return when {
            upload.isSuccess -> Result.success()
            upload.exceptionOrNull() is UploadRejected -> Result.success()  // rejected data: do not retry it
            else -> Result.retry()
        }
    }
}

/**
 * Asks the server to delete this user's stored summaries. Runs even though sharing is off,
 * because that is the point. It retries on network errors and gives up after a long outage.
 */
class HealthDeletionWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (!BackendSeams.isHealthConfigured) return Result.success()
        val deleted = BackendSeams.health.deleteHealthSummaries()
        return when {
            deleted.isSuccess -> Result.success()
            runAttemptCount >= 12 -> Result.success()
            else -> Result.retry()
        }
    }
}

object HealthSummaryScheduler {

    private const val WORK_NAME = "health-summary"
    private const val DELETE_WORK_NAME = "health-summary-delete"

    fun setEnabled(context: Context, enabled: Boolean) {
        val workManager = WorkManager.getInstance(context)
        if (!enabled) {
            workManager.cancelUniqueWork(WORK_NAME)
            val delete = OneTimeWorkRequestBuilder<HealthDeletionWorker>()
                .setConstraints(
                    Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
                )
                .build()
            workManager.enqueueUniqueWork(DELETE_WORK_NAME, ExistingWorkPolicy.REPLACE, delete)
            return
        }
        val request = PeriodicWorkRequestBuilder<HealthSummaryWorker>(6, TimeUnit.HOURS)
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .build()
            )
            .build()
        workManager.enqueueUniquePeriodicWork(
            WORK_NAME,
            ExistingPeriodicWorkPolicy.UPDATE,
            request,
        )
    }
}
