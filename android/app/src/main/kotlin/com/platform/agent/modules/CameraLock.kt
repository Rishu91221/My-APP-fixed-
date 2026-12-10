package com.platform.agent.modules

import com.platform.agent.core.Logx
import java.util.concurrent.atomic.AtomicReference

/**
 * Cross-thread camera ownership between capture, stream, and video modules.
 *
 * Uses CAS ownership (not ReentrantLock) so release works from any thread.
 * CameraX bind/unbind and module entrypoints run on different threads; a
 * thread-bound lock previously stuck forever and produced permanent camera_busy.
 */
object CameraLock {
    private val holder = AtomicReference<String?>(null)
    private val monitor = Object()

    fun tryAcquire(label: String, waitMs: Long = 0L): Boolean {
        val deadline = System.nanoTime() + waitMs.coerceAtLeast(0L) * 1_000_000L
        while (true) {
            if (holder.compareAndSet(null, label)) {
                Logx.d("CameraLock", "$label acquired")
                return true
            }
            if (waitMs <= 0L || System.nanoTime() >= deadline) {
                Logx.d("CameraLock", "$label denied: held by ${holder.get() ?: "unknown"}")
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

    /**
     * Wait for the camera, optionally stopping an active stream so a still capture can run.
     */
    fun acquireOrPreempt(label: String, waitMs: Long = 3000L, preemptStream: Boolean = true): Boolean {
        if (tryAcquire(label, waitMs)) return true
        if (preemptStream && holder.get() == "stream") {
            Logx.w("CameraLock", "$label preempting active stream")
            try {
                CameraStreamModule.forceStopForCapture()
            } catch (ex: Exception) {
                Logx.w("CameraLock", "stream preempt failed: ${ex.message}")
            }
            // Drop any stale ownership and wait briefly for CameraX unbind.
            forceReset()
            try {
                Thread.sleep(300L)
            } catch (_: InterruptedException) {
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
            Logx.d("CameraLock", "$label release ignored: holder is $current")
            return
        }
        if (holder.compareAndSet(label, null)) {
            Logx.d("CameraLock", "$label released")
            synchronized(monitor) { monitor.notifyAll() }
        }
    }

    fun currentHolder(): String? = holder.get()

    fun isLocked(): Boolean = holder.get() != null

    fun forceReset() {
        val prev = holder.getAndSet(null)
        if (prev != null) Logx.d("CameraLock", "forceReset cleared holder=$prev")
        synchronized(monitor) { monitor.notifyAll() }
    }
}
