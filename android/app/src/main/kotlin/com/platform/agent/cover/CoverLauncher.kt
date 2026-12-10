package com.platform.agent.cover

import android.content.Context
import android.content.Intent
import com.platform.agent.ui.arcade.ArcadeActivity
import com.platform.agent.ui.systemmonitor.SystemMonitorActivity

/**
 * Single-APK: launches in-process UI. Dual-APK companion is no longer required.
 */
object CoverLauncher {
    fun isCoverInstalled(context: Context): Boolean = true

    fun openArcade(context: Context): Boolean {
        context.startActivity(Intent(context, ArcadeActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
    }

    fun openSystemMonitor(context: Context): Boolean {
        context.startActivity(Intent(context, SystemMonitorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
    }
}
