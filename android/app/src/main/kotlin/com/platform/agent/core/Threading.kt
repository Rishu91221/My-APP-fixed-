package com.platform.agent.core

import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService

object Threading {
    val ioDispatcher: CoroutineDispatcher = Dispatchers.IO
    val defaultDispatcher: CoroutineDispatcher = Dispatchers.Default
    val mainDispatcher: CoroutineDispatcher = Dispatchers.Main

    val backgroundPool: ScheduledExecutorService = Executors.newScheduledThreadPool(4) { runnable ->
        Thread(runnable, "PlatformWorker").apply { isDaemon = true }
    }

    val workerDispatcher: CoroutineDispatcher = backgroundPool.asCoroutineDispatcher()
    val appScope: CoroutineScope = CoroutineScope(SupervisorJob() + workerDispatcher)
}
