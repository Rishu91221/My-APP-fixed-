package com.platform.agent.core

import android.os.SystemClock

object Clock {
    fun wallMillis(): Long = System.currentTimeMillis()
    fun wallSeconds(): Long = System.currentTimeMillis() / 1000L
    fun monotonicMillis(): Long = SystemClock.elapsedRealtime()
    fun monotonicNanos(): Long = SystemClock.elapsedRealtimeNanos()
}
