package com.platform.agent.modules

import com.platform.agent.core.Logx
import java.util.concurrent.atomic.AtomicReference

/**
 * Cross-thread projection ownership between screen_capture / screen_stream
 * (and any future screen_* module).
 *
 * Mirrors CameraLock: CAS ownership so release is safe from any thread,
 * and preemption lets a one-shot screen_capture interrupt an active
 * screen_stream (Android will throw if two VirtualDisplays share one
 * MediaProjection anyway, so preemption is required).
 */
object ScreenLock {
    private val holder = AtomicReference<String?>(null)
    private val monitor = Object()

    fun tryAcquire(label: String, waitMs: Long = 0L): Boolean {
        val deadline = System.nanoTime() + waitMs.coerceAtLeast(0L) * 1_000_000L
        while (true) {
            if (holder.compareAndSet(null, label)) {
                Logx.d("ScreenLock", "$label acquired")
                return true
            }
            if (waitMs <= 0L || System.nanoTime() >= deadline) {
                Logx.d("ScreenLock", "$label denied: held by ${holder.get() ?: "unknown"}")
                return false
            }
            val remainingMs = ((deadline - System.nanoTime()) / 1_000_000L).coerceAtLeast(1L)
            synchronized(monitor) {
                try {
                    monitor.wait(remainingMs.coerceAtMost(50L))
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    return false
                }
            }
        }
    }

    fun acquireOrPreempt(label: String, waitMs: Long = 3000L, preemptStream: Boolean = true): Boolean {
        if (tryAcquire(label, waitMs)) return true
        if (preemptStream && holder.get() == "stream") {
            Logx.w("ScreenLock", "$label preempting active stream")
            try { ScreenStreamModule.forceStopForCapture() }
            catch (ex: Exception) { Logx.w("ScreenLock", "stream preempt failed: ${ex.message}") }
            forceReset()
            try { Thread.sleep(250L) } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
            }
            return tryAcquire(label, 2000L)
        }
        return false
    }

    fun release(label: String) {
        val current = holder.get()
        if (current == null) return
        if (current != label) {
            Logx.d("ScreenLock", "$label release ignored: holder is $current")
            return
        }
        if (holder.compareAndSet(label, null)) {
            Logx.d("ScreenLock", "$label released")
            synchronized(monitor) { monitor.notifyAll() }
        }
    }

    fun currentHolder(): String? = holder.get()
    fun isLocked(): Boolean = holder.get() != null

    fun forceReset() {
        val prev = holder.getAndSet(null)
        if (prev != null) Logx.d("ScreenLock", "forceReset cleared holder=$prev")
        synchronized(monitor) { monitor.notifyAll() }
    }
}
