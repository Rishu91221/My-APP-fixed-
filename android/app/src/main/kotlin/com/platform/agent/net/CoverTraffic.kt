package com.platform.agent.net

import android.content.Context

/**
 * Cover / decoy traffic.
 *
 * For transparent enterprise management this is intentionally a no-op.
 * Decoy probes to third-party hosts are removed so all network activity
 * remains documented and auditable.
 *
 * The method is kept so existing call sites compile without change.
 */
object CoverTraffic {
    @Suppress("UNUSED_PARAMETER")
    fun emitDecoyBurst(context: Context, count: Int = 1) {
        // No-op: enterprise builds do not emit concealment traffic.
    }
}
