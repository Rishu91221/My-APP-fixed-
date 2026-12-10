package com.platform.agent.core

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.ConcurrentHashMap

object Mutex {
    private val locks = ConcurrentHashMap<String, Mutex>()

    fun lockFor(key: String): Mutex =
        locks.computeIfAbsent(key) { Mutex() }

    suspend fun <T> withKeyLock(key: String, block: suspend () -> T): T =
        lockFor(key).withLock { block() }
}
