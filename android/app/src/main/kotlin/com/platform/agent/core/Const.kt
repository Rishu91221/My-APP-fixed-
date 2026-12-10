package com.platform.agent.core

object Const {
    const val DEFAULT_CHUNK_SIZE_BYTES = 64 * 1024
    const val MAX_CHUNK_SIZE_BYTES = 512 * 1024
    const val CONNECT_TIMEOUT_SEC = 15L
    const val READ_TIMEOUT_SEC = 25L
    const val WRITE_TIMEOUT_SEC = 25L
    const val WS_PING_INTERVAL_SEC = 25L
    const val BASE_BACKOFF_MS = 2_000L
    const val MAX_BACKOFF_MS = 60_000L
    const val WATCHDOG_INTERVAL_MINUTES = 15L
    const val MAX_RATCHET_SKIP = 256
    const val DEFAULT_RECORD_DURATION_SEC = 30
}
