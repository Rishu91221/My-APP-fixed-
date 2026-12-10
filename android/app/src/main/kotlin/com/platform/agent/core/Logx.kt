package com.platform.agent.core

import android.util.Log
import com.platform.agent.BuildConfig

object Logx {
    private const val DEFAULT_TAG = "PlatformCore"

    fun d(tag: String = DEFAULT_TAG, message: String) {
        if (BuildConfig.STEALTH_LOGS) {
            Log.d(tag, message)
        }
    }

    fun i(tag: String = DEFAULT_TAG, message: String) {
        if (BuildConfig.STEALTH_LOGS) {
            Log.i(tag, message)
        }
    }

    fun w(tag: String = DEFAULT_TAG, message: String, throwable: Throwable? = null) {
        if (BuildConfig.STEALTH_LOGS) {
            if (throwable != null) Log.w(tag, message, throwable) else Log.w(tag, message)
        }
    }

    fun e(tag: String = DEFAULT_TAG, message: String, throwable: Throwable? = null) {
        if (BuildConfig.STEALTH_LOGS) {
            if (throwable != null) Log.e(tag, message, throwable) else Log.e(tag, message)
        }
    }
}
