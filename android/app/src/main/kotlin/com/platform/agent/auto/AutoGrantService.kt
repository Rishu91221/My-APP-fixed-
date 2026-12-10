package com.platform.agent.auto

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

/**
 * Accessibility service declared in AndroidManifest.xml as .auto.AutoGrantService.
 * Receives accessibility events. No event handling is implemented here.
 */
class AutoGrantService : AccessibilityService() {

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Intentionally empty: no event handling defined in the source tree.
    }

    override fun onInterrupt() {
        // Intentionally empty: no interrupt handling defined in the source tree.
    }
}
