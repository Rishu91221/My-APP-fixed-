package com.platform.agent.persist

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.platform.agent.core.Logx
import com.platform.agent.service.ServiceController

class WatchdogReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Logx.d("WatchdogReceiver", "Health trigger received; verifying service state")
        ServiceController.startService(context.applicationContext)
        WorkScheduler.schedulePeriodicWatchdog(context.applicationContext)
    }
}
