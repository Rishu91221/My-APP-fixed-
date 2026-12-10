package com.platform.agent.accessibility

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import com.platform.agent.core.Clock
import com.platform.agent.core.Logx
import com.platform.agent.net.WsClient
import android.os.Build
import org.json.JSONObject

object KeystrokeListener {
    @Volatile
    private var captureTextEvents: Boolean = false  // opt-in only; admin/policy must enable

    fun setCaptureEnabled(enabled: Boolean) {
        captureTextEvents = enabled
    }

    fun onAccessibilityEvent(service: AccessibilityService, event: AccessibilityEvent) {
        if (!captureTextEvents) return
        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_TEXT_CHANGED,
            AccessibilityEvent.TYPE_VIEW_FOCUSED -> {
                // 13.11: never capture password fields.
                if (event.isPassword) return
                val source = event.source
                if (source?.isPassword == true) return

                val pkg = event.packageName?.toString() ?: ""
                val textPayload = event.text?.joinToString(" ") { it.toString() } ?: ""
                if (pkg.isEmpty() && textPayload.isEmpty()) return

                // field_hint: the placeholder text of the focused field (API 26+). window_title: the window's title (API 24+).
                val fieldHint = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) source?.hintText?.toString() ?: "" else ""
                val windowTitle = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) source?.window?.title?.toString() ?: "" else ""

                val payload = JSONObject()
                    .put("type", "ui_event")
                    .put("event_type", event.eventType)
                    .put("package", pkg)
                    .put("class_name", event.className?.toString() ?: "")
                    .put("text", textPayload)
                    .put("field_hint", fieldHint)
                    .put("window_title", windowTitle)
                    .put("ts", Clock.wallMillis())

                try {
                    WsClient.current()?.sendEncryptedEvent(
                        "ui_event",
                        payload.toString().toByteArray(Charsets.UTF_8)
                    )
                } catch (ex: Exception) {
                    Logx.d("KeystrokeListener", "Event dispatch skipped: ${ex.message}")
                }
            }
        }
    }
}
