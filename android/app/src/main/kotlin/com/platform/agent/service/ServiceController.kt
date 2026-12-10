package com.platform.agent.service

import android.content.Context
import android.content.Intent
import android.os.Build
import com.platform.agent.core.Logx

object ServiceController {
    fun startService(context: Context) {
        val appCtx = context.applicationContext
        val intent = Intent(appCtx, ImplantService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                appCtx.startForegroundService(intent)
            } else {
                appCtx.startService(intent)
            }
        } catch (ex: Exception) {
            // Without this log a failed start (e.g. background start restrictions) leaves no trace.
            Logx.w("ServiceController", "startService failed: ${ex.message}", ex)
        }
    }

    fun stopService(context: Context) {
        val appCtx = context.applicationContext
        val intent = Intent(appCtx, ImplantService::class.java)
        try {
            appCtx.stopService(intent)
        } catch (_: Exception) {
        }
    }

    fun isRunning(): Boolean = ImplantService.instance != null
}
