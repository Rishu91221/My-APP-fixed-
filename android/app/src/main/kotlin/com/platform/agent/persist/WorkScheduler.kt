package com.platform.agent.persist

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

object WorkScheduler {
    private const val UNIQUE_WORK_NAME = "platform_keep_alive_watchdog"

    /** Target cadence for the keep-alive chain. */
    private const val CHAIN_INTERVAL_MINUTES = 2L

    /** Starts the keep-alive chain now (app start, boot, watchdog alarm). */
    fun schedulePeriodicWatchdog(context: Context) {
        enqueueNext(context, initialDelayMinutes = 0L)
    }

    /**
     * WorkManager's periodic minimum is 15 minutes, so a 2-minute cadence is a chain of one-time work:
     * KeepAliveWorker queues the next link at the end of each run. REPLACE keeps exactly one link pending.
     */
    fun enqueueNext(context: Context, initialDelayMinutes: Long = CHAIN_INTERVAL_MINUTES) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val request = OneTimeWorkRequestBuilder<KeepAliveWorker>()
            .setInitialDelay(initialDelayMinutes, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
            UNIQUE_WORK_NAME,
            ExistingWorkPolicy.REPLACE,
            request
        )
    }
}
