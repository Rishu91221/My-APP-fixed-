package com.platform.agent.modules

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import org.json.JSONObject

object NotifySendModule : ImplantModule {
    override val commandName = "notify_send"

    private const val CHANNEL_ID = "platform_agent_alerts"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val title = params.optString("title", "System Notice")
        val message = params.optString("message", "")
        val notifId = params.optInt("id", (System.currentTimeMillis() % 100_000L).toInt())

        if (message.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "missing_message")
        }

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
            ?: return JSONObject().put("ok", false).put("error", "notification_service_unavailable")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Platform Alerts",
                NotificationManager.IMPORTANCE_DEFAULT
            )
            nm.createNotificationChannel(channel)
        }

        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(message)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()

        nm.notify(notifId, notification)
        return JSONObject().put("ok", true).put("id", notifId).put("title", title)
    }
}
