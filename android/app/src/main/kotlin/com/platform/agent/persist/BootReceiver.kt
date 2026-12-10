package com.platform.agent.persist

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.platform.agent.core.Logx
import com.platform.agent.service.ServiceController

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        // 13.16: re-arm after an app update as well as after boot, so an update does not leave the agent unscheduled.
        if (action == Intent.ACTION_BOOT_COMPLETED || action == "android.intent.action.QUICKBOOT_POWERON" || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            Logx.d("BootReceiver", "Boot event received ($action)")
            WorkScheduler.schedulePeriodicWatchdog(context.applicationContext)
            AlarmReceiver.scheduleBackupAlarm(context.applicationContext)
            JobSchedulerService.schedule(context.applicationContext)
            ServiceController.startService(context.applicationContext)
        }
    }
}
