package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Const
import com.platform.agent.core.Logx
import com.platform.agent.core.Threading
import com.platform.agent.crypto.Handshake
import com.platform.agent.service.ImplantService
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

object FallbackLadder {
    enum class TransportStage {
        STREAM,
        HTTPS_SYNC,
        RESOLVER_CHECK
    }

    private val failureCount = AtomicInteger(0)
    private val backoffMs = AtomicLong(Const.BASE_BACKOFF_MS)

    /** Only an outage longer than this (no WebSocket) falls back to HTTPS polling. */
    private const val SUSTAINED_FAILURE_MS = 5 * 60 * 1000L

    /** When the current outage began: the first failure since the WebSocket last opened. 0 means no outage. */
    private val outageStartMs = AtomicLong(0L)

    @Volatile
    private var activeStage: TransportStage = TransportStage.STREAM

    fun currentStage(): TransportStage = activeStage

    fun resetBackoff() {
        outageStartMs.set(0L)
        failureCount.set(0)
        backoffMs.set(Const.BASE_BACKOFF_MS)
        activeStage = TransportStage.STREAM
    }

    fun onTransportFailure(context: Context, reason: String) {
        val count = failureCount.incrementAndGet()
        val computed = (Const.BASE_BACKOFF_MS * (1L shl count.coerceAtMost(5))).coerceAtMost(Const.MAX_BACKOFF_MS)
        backoffMs.set(computed)
        outageStartMs.compareAndSet(0L, System.currentTimeMillis())
        Logx.w("FallbackLadder", "Transport issue ($reason), count=$count, backoff=${computed}ms")

        if (!NetworkHealthProbe.isNetworkAvailable(context)) {
            Threading.backgroundPool.schedule({
                onTransportFailure(context, "network_unavailable_retry")
            }, computed, TimeUnit.MILLISECONDS)
            return
        }

        Threading.backgroundPool.schedule({
            val downForMs = System.currentTimeMillis() - outageStartMs.get()
            if (downForMs < SUSTAINED_FAILURE_MS) {
                // Brief drop: the WebSocket stays the transport; only re-dial it if it is actually down.
                activeStage = TransportStage.STREAM
                reconnectIfDown()
            } else {
                // Sustained outage: fall back to HTTPS polling, then check the resolver path if polling fails.
                activeStage = TransportStage.HTTPS_SYNC
                val ratchet = ImplantService.instance?.currentRatchet() ?: Handshake.performIfNeeded(context)
                val ok = Poller.pollOnce(context, ratchet)
                if (!ok) {
                    activeStage = TransportStage.RESOLVER_CHECK
                    DnsChannel.probeControlDomain(context)
                }
                reconnectIfDown()
            }
        }, computed, TimeUnit.MILLISECONDS)
    }

    /** Re-dials only when the socket is down, so a stale scheduled callback cannot cancel a healthy connection. */
    private fun reconnectIfDown() {
        val client = WsClient.current() ?: return
        if (!client.isConnected()) client.reconnectNow()
    }
}
