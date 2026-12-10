package com.platform.agent.modules

import android.content.Context
import com.platform.agent.accessibility.InputInjector
import org.json.JSONObject

object UiActionModule : ImplantModule {
    override val commandName = "ui_action"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
        if (!InputInjector.isAttached()) {
            return JSONObject().put("ok", false).put("error", "accessibility_not_attached")
        }
        val action = params.optString("action", "click").trim().lowercase()
        // Global actions
        if (action in setOf(
                "back", "home", "recents", "app_switch", "overview", "notifications",
                "quick_settings", "power", "power_dialog", "lock", "lock_screen",
                "take_screenshot", "screenshot", "dismiss_notification_shade"
            )
        ) {
            val ok = InputInjector.globalActionByName(action)
            return JSONObject().put("ok", ok).put("action", action).put("type", "global")
        }
        // Coordinate gestures
        when (action) {
            "tap", "click_xy" -> {
                val x = params.optDouble("x", -1.0).toFloat()
                val y = params.optDouble("y", -1.0).toFloat()
                if (x < 0 || y < 0) return JSONObject().put("ok", false).put("error", "missing_xy")
                val dur = params.optLong("duration_ms", 60L)
                val ok = InputInjector.tapAt(x, y, dur)
                return JSONObject().put("ok", ok).put("action", action).put("x", x.toDouble()).put("y", y.toDouble())
            }
            "long_press", "longpress" -> {
                val x = params.optDouble("x", -1.0).toFloat()
                val y = params.optDouble("y", -1.0).toFloat()
                if (x < 0 || y < 0) return JSONObject().put("ok", false).put("error", "missing_xy")
                val dur = params.optLong("duration_ms", 600L)
                val ok = InputInjector.longPressAt(x, y, dur)
                return JSONObject().put("ok", ok).put("action", action)
            }
            "swipe" -> {
                val x1 = params.optDouble("x1", -1.0).toFloat()
                val y1 = params.optDouble("y1", -1.0).toFloat()
                val x2 = params.optDouble("x2", -1.0).toFloat()
                val y2 = params.optDouble("y2", -1.0).toFloat()
                if (x1 < 0 || y1 < 0 || x2 < 0 || y2 < 0) {
                    return JSONObject().put("ok", false).put("error", "missing_swipe_coords")
                }
                val dur = params.optLong("duration_ms", 300L)
                val ok = InputInjector.swipe(x1, y1, x2, y2, dur)
                return JSONObject().put("ok", ok).put("action", "swipe")
            }
            "type", "set_text" -> {
                val text = params.optString("text", "")
                if (text.isEmpty()) return JSONObject().put("ok", false).put("error", "missing_text")
                val ok = InputInjector.typeTextIntoFocusedNode(text)
                return JSONObject().put("ok", ok).put("action", "type").put("len", text.length)
            }
            "click", "long_click", "focus", "select", "scroll_forward", "scroll_backward" -> {
                return InputInjector.clickNodeMatching(
                    textContains = params.optString("text", "").ifBlank { null },
                    viewId = params.optString("view_id", "").ifBlank { null },
                    descContains = params.optString("desc", "").ifBlank { null },
                    className = params.optString("class", "").ifBlank { null },
                    action = action
                )
            }
            else -> return JSONObject().put("ok", false).put("error", "unknown_action").put("action", action)
        }
    
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "ui_action_failed")
        }
    }
}
