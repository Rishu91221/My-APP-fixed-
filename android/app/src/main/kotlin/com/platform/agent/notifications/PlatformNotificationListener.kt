package com.platform.agent.notifications

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.platform.agent.core.Logx
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Optional NotificationListenerService for device-wide notification visibility.
 * Operator must enable notification access for the agent in system settings.
 */
class PlatformNotificationListener : NotificationListenerService() {

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
        Logx.i(TAG, "Notification listener connected")
    }

    override fun onListenerDisconnected() {
        if (instance === this) instance = null
        Logx.w(TAG, "Notification listener disconnected")
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        recent[sbn.key] = snapshot(sbn)
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn == null) return
        recent.remove(sbn.key)
    }

    companion object {
        private const val TAG = "PlatformNotifListener"
        @Volatile
        private var instance: PlatformNotificationListener? = null
        private val recent = ConcurrentHashMap<String, JSONObject>()

        fun isConnected(): Boolean = instance != null

        fun listActive(limit: Int = 50): JSONObject {
            val svc = instance
            val arr = JSONArray()
            return try {
                if (svc != null) {
                    val active = svc.activeNotifications ?: emptyArray()
                    for ((idx, sbn) in active.withIndex()) {
                        if (idx >= limit) break
                        arr.put(snapshot(sbn))
                    }
                } else {
                    // Fallback to cached posted map
                    var n = 0
                    for (v in recent.values) {
                        if (n >= limit) break
                        arr.put(v)
                        n++
                    }
                }
                JSONObject()
                    .put("ok", true)
                    .put("listener_connected", svc != null)
                    .put("permission_granted", svc != null)
                    .put("empty", arr.length() == 0)
                    .put("count", arr.length())
                    .put("notifications", arr)
                    .put(
                        "hint",
                        if (svc == null) {
                            "notification_access_disabled"
                        } else if (arr.length() == 0) {
                            "no_active_notifications"
                        } else {
                            JSONObject.NULL
                        }
                    )
            } catch (ex: SecurityException) {
                JSONObject().put("ok", false).put("error", "permission_denied").put("listener_connected", false)
            } catch (ex: Exception) {
                JSONObject().put("ok", false).put("error", ex.message ?: "notifications_failed")
            }
        }

        private fun snapshot(sbn: StatusBarNotification): JSONObject {
            val n = sbn.notification
            val extras = n.extras
            return JSONObject()
                .put("key", sbn.key)
                .put("package", sbn.packageName)
                .put("id", sbn.id)
                .put("tag", sbn.tag ?: "")
                .put("post_time", sbn.postTime)
                .put("is_ongoing", sbn.isOngoing)
                .put("is_clearable", sbn.isClearable)
                .put("title", extras?.getCharSequence(android.app.Notification.EXTRA_TITLE)?.toString() ?: "")
                .put("text", extras?.getCharSequence(android.app.Notification.EXTRA_TEXT)?.toString() ?: "")
                .put("sub_text", extras?.getCharSequence(android.app.Notification.EXTRA_SUB_TEXT)?.toString() ?: "")
                .put("channel_id", try { n.channelId ?: "" } catch (_: Exception) { "" })
        }
    }
}
