package com.platform.agent.accessibility

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Full accessibility interaction surface:
 * global actions, node actions, text search, taps, swipes, multi-stroke gestures.
 */
object InputInjector {
    @Volatile
    private var serviceRef: AccessibilityService? = null

    fun attachService(service: AccessibilityService?) {
        serviceRef = service
    }

    fun serviceOrNull(): AccessibilityService? = serviceRef

    fun isAttached(): Boolean = serviceRef != null

    fun statusJson(): JSONObject =
        JSONObject()
            .put("ok", true)
            .put("accessibility_attached", serviceRef != null)
            .put("has_root", serviceRef?.rootInActiveWindow != null)

    fun performGlobal(globalActionId: Int): Boolean {
        val svc = serviceRef ?: return false
        return try {
            svc.performGlobalAction(globalActionId)
        } catch (_: Exception) {
            false
        }
    }

    fun globalActionByName(name: String): Boolean {
        val id = when (name.lowercase().trim()) {
            "back" -> AccessibilityService.GLOBAL_ACTION_BACK
            "home" -> AccessibilityService.GLOBAL_ACTION_HOME
            "recents", "app_switch", "overview" -> AccessibilityService.GLOBAL_ACTION_RECENTS
            "notifications" -> AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
            "quick_settings" -> AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS
            "power", "power_dialog" -> AccessibilityService.GLOBAL_ACTION_POWER_DIALOG
            "lock", "lock_screen" -> AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN
            "take_screenshot", "screenshot" -> AccessibilityService.GLOBAL_ACTION_TAKE_SCREENSHOT
            "dismiss_notification_shade" -> AccessibilityService.GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE
            else -> return false
        }
        return performGlobal(id)
    }

    fun tapAt(x: Float, y: Float, durationMs: Long = 60L): Boolean {
        val svc = serviceRef ?: return false
        return dispatchStroke(svc, x, y, x, y, durationMs.coerceIn(20L, 2000L))
    }

    fun longPressAt(x: Float, y: Float, durationMs: Long = 600L): Boolean {
        val svc = serviceRef ?: return false
        return dispatchStroke(svc, x, y, x, y, durationMs.coerceIn(300L, 3000L))
    }

    fun swipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long = 300L): Boolean {
        val svc = serviceRef ?: return false
        return dispatchStroke(svc, x1, y1, x2, y2, durationMs.coerceIn(50L, 5000L))
    }

    fun dispatchGesturePath(points: List<Pair<Float, Float>>, durationMs: Long = 400L): Boolean {
        val svc = serviceRef ?: return false
        if (points.size < 2) return false
        return try {
            val path = Path().apply {
                moveTo(points[0].first, points[0].second)
                for (i in 1 until points.size) {
                    lineTo(points[i].first, points[i].second)
                }
            }
            val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs.coerceIn(50L, 8000L))
            val gesture = GestureDescription.Builder().addStroke(stroke).build()
            val latch = CountDownLatch(1)
            val ok = AtomicBoolean(false)
            svc.dispatchGesture(
                gesture,
                object : AccessibilityService.GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        ok.set(true)
                        latch.countDown()
                    }

                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        ok.set(false)
                        latch.countDown()
                    }
                },
                null
            )
            latch.await(durationMs + 1500L, TimeUnit.MILLISECONDS)
            ok.get()
        } catch (_: Exception) {
            false
        }
    }

    private fun dispatchStroke(
        svc: AccessibilityService,
        x1: Float,
        y1: Float,
        x2: Float,
        y2: Float,
        durationMs: Long
    ): Boolean {
        return try {
            val path = Path().apply {
                moveTo(x1, y1)
                lineTo(x2, y2)
            }
            val stroke = GestureDescription.StrokeDescription(path, 0L, durationMs)
            val gesture = GestureDescription.Builder().addStroke(stroke).build()
            val latch = CountDownLatch(1)
            val ok = AtomicBoolean(false)
            svc.dispatchGesture(
                gesture,
                object : AccessibilityService.GestureResultCallback() {
                    override fun onCompleted(gestureDescription: GestureDescription?) {
                        ok.set(true)
                        latch.countDown()
                    }

                    override fun onCancelled(gestureDescription: GestureDescription?) {
                        ok.set(false)
                        latch.countDown()
                    }
                },
                null
            )
            latch.await(durationMs + 1200L, TimeUnit.MILLISECONDS)
            ok.get()
        } catch (_: Exception) {
            false
        }
    }

    fun typeTextIntoFocusedNode(text: String): Boolean {
        // Revalidate service attachment and live root before every action (stale targets).
        val svc = serviceRef ?: return false
        if (svc.rootInActiveWindow == null) return false
        val root = svc.rootInActiveWindow ?: return false
        val target = findFocusedEditable(root) ?: return false
        return try {
            // Node may have gone stale between find and act
            if (!target.refresh()) return false
            val args = Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
            }
            target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
        } catch (_: Exception) {
            false
        } finally {
            try { target.recycle() } catch (_: Exception) {}
            try { root.recycle() } catch (_: Exception) {}
        }
    }

    fun clickNodeMatching(
        textContains: String? = null,
        viewId: String? = null,
        descContains: String? = null,
        className: String? = null,
        action: String = "click"
    ): JSONObject {
        val svc = serviceRef
            ?: return JSONObject().put("ok", false).put("error", "accessibility_not_attached")
        // Revalidate attachment and live window before walking the tree
        if (svc.rootInActiveWindow == null) {
            return JSONObject().put("ok", false).put("error", "no_root_window")
        }
        val root = svc.rootInActiveWindow
            ?: return JSONObject().put("ok", false).put("error", "no_root_window")
        return try {
            val matches = ArrayList<AccessibilityNodeInfo>()
            collectMatches(root, textContains, viewId, descContains, className, matches, 40)
            if (matches.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "no_match")
            }
            val node = matches[0]
            if (!node.refresh()) {
                return JSONObject().put("ok", false).put("error", "stale_target")
            }
            val bounds = Rect()
            node.getBoundsInScreen(bounds)
            val acted = when (action.lowercase()) {
                "long_click", "longclick" -> node.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK)
                "focus" -> node.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
                "clear_focus" -> node.performAction(AccessibilityNodeInfo.ACTION_CLEAR_FOCUS)
                "select" -> node.performAction(AccessibilityNodeInfo.ACTION_SELECT)
                "scroll_forward" -> node.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)
                "scroll_backward" -> node.performAction(AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD)
                else -> {
                    if (node.isClickable) {
                        node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                    } else {
                        // Fallback: gesture tap center of bounds
                        tapAt(bounds.exactCenterX(), bounds.exactCenterY())
                    }
                }
            }
            JSONObject()
                .put("ok", acted)
                .put("action", action)
                .put("matched", matches.size)
                .put("text", node.text?.toString() ?: "")
                .put("viewId", node.viewIdResourceName ?: "")
                .put(
                    "bounds",
                    JSONObject()
                        .put("l", bounds.left)
                        .put("t", bounds.top)
                        .put("r", bounds.right)
                        .put("b", bounds.bottom)
                )
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "click_failed")
        } finally {
            try {
                root.recycle()
            } catch (_: Exception) {
            }
        }
    }

    fun findNodes(
        textContains: String? = null,
        viewId: String? = null,
        descContains: String? = null,
        className: String? = null,
        limit: Int = 30
    ): JSONObject {
        val svc = serviceRef
            ?: return JSONObject().put("ok", false).put("error", "accessibility_not_attached")
        val root = svc.rootInActiveWindow
            ?: return JSONObject().put("ok", false).put("error", "no_root_window")
        return try {
            val matches = ArrayList<AccessibilityNodeInfo>()
            collectMatches(root, textContains, viewId, descContains, className, matches, limit.coerceIn(1, 100))
            val arr = JSONArray()
            for (node in matches) {
                val r = Rect()
                node.getBoundsInScreen(r)
                arr.put(
                    JSONObject()
                        .put("text", node.text?.toString() ?: "")
                        .put("desc", node.contentDescription?.toString() ?: "")
                        .put("viewId", node.viewIdResourceName ?: "")
                        .put("class", node.className?.toString() ?: "")
                        .put("clickable", node.isClickable)
                        .put("editable", node.isEditable)
                        .put(
                            "bounds",
                            JSONObject()
                                .put("l", r.left)
                                .put("t", r.top)
                                .put("r", r.right)
                                .put("b", r.bottom)
                        )
                )
            }
            JSONObject().put("ok", true).put("count", arr.length()).put("nodes", arr)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "find_failed")
        } finally {
            try {
                root.recycle()
            } catch (_: Exception) {
            }
        }
    }

    private fun collectMatches(
        node: AccessibilityNodeInfo,
        textContains: String?,
        viewId: String?,
        descContains: String?,
        className: String?,
        out: MutableList<AccessibilityNodeInfo>,
        limit: Int
    ) {
        if (out.size >= limit) return
        val text = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""
        val vid = node.viewIdResourceName ?: ""
        val cls = node.className?.toString() ?: ""
        var match = true
        if (!textContains.isNullOrBlank()) {
            match = match && text.contains(textContains, ignoreCase = true)
        }
        if (!viewId.isNullOrBlank()) {
            match = match && (vid == viewId || vid.endsWith("/$viewId") || vid.contains(viewId))
        }
        if (!descContains.isNullOrBlank()) {
            match = match && desc.contains(descContains, ignoreCase = true)
        }
        if (!className.isNullOrBlank()) {
            match = match && cls.contains(className, ignoreCase = true)
        }
        // If no filters provided, do not match everything
        val anyFilter =
            !textContains.isNullOrBlank() ||
                !viewId.isNullOrBlank() ||
                !descContains.isNullOrBlank() ||
                !className.isNullOrBlank()
        if (anyFilter && match) {
            out.add(node)
        }
        for (i in 0 until node.childCount) {
            if (out.size >= limit) return
            val child = node.getChild(i) ?: continue
            collectMatches(child, textContains, viewId, descContains, className, out, limit)
        }
    }

    private fun findFocusedEditable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isFocused && node.isEditable) return AccessibilityNodeInfo.obtain(node)
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findFocusedEditable(child)
            if (found != null) return found
        }
        return null
    }
}
