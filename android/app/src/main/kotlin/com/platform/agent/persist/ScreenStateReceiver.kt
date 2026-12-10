package com.platform.agent.persist

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.platform.agent.core.Logx
import com.platform.agent.net.WsClient
import com.platform.agent.service.ServiceController

class ScreenStateReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_SCREEN_ON -> {
                Logx.d("ScreenStateReceiver", "Display active -> checking transport")
                ServiceController.startService(context.applicationContext)
                WsClient.current()?.reconnectNow()
            }
            Intent.ACTION_SCREEN_OFF -> {
                Logx.d("ScreenStateReceiver", "Display inactive")
            }
        }
    }
}
