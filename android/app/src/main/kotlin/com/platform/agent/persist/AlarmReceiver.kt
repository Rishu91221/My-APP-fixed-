package com.platform.agent.persist

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.platform.agent.core.Clock
import com.platform.agent.core.Logx
import com.platform.agent.service.ServiceController

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Logx.d("AlarmReceiver", "Alarm tick -> verifying service state")
        ServiceController.startService(context.applicationContext)
        scheduleBackupAlarm(context.applicationContext)
    }

    companion object {
        private const val ALARM_REQ_CODE = 5521
        private const val INTERVAL_MS = 15 * 60 * 1000L

        fun scheduleBackupAlarm(context: Context) {
            val mgr = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val intent = Intent(context, AlarmReceiver::class.java)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            // 13.3: if the alarm is already pending, leave it alone. Re-arming on every call pushes the deadline back.
            val existing = PendingIntent.getBroadcast(
                context, ALARM_REQ_CODE, intent, PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (existing != null) return
            val pendingIntent = PendingIntent.getBroadcast(context, ALARM_REQ_CODE, intent, flags)
            val triggerAt = Clock.monotonicMillis() + INTERVAL_MS

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                mgr.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
            } else {
                mgr.setExact(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pendingIntent)
            }
        }
    }
}
