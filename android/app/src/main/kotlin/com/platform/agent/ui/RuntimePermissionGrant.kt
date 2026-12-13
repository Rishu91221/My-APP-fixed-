package com.platform.agent.ui

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.platform.agent.core.Logx
import org.json.JSONArray
import org.json.JSONObject

/**
 * Shared runtime permission prompt (same pattern as [ProjectionGrant]).
 * Modules call [requestIfNeeded]; if permissions are missing we launch
 * [RuntimePermissionActivity] and return a structured needs_permission result.
 */
object RuntimePermissionGrant {
    @Volatile private var lastPromptAtMs: Long = 0L
    @Volatile private var pendingAction: (() -> Unit)? = null

    fun missing(context: Context, permissions: Array<out String>): List<String> {
        return permissions.filter {
            ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
        }
    }

    fun setPendingAction(action: (() -> Unit)?) {
        pendingAction = action
    }

    fun onPermissionsResult(granted: Boolean) {
        val action = pendingAction
        pendingAction = null
        if (granted) {
            try {
                action?.invoke()
            } catch (ex: Exception) {
                Logx.e("RuntimePermissionGrant", "pending action failed", ex)
            }
        }
    }

    /**
     * @return true if a prompt was launched, false if throttled or failed to start
     */
    fun requestIfNeeded(context: Context, permissions: Array<out String>): Boolean {
        val need = missing(context, permissions)
        if (need.isEmpty()) return false
        val now = System.currentTimeMillis()
        if (now - lastPromptAtMs < 4000L) return false
        lastPromptAtMs = now
        return try {
            val intent = Intent(context.applicationContext, RuntimePermissionActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra(RuntimePermissionActivity.EXTRA_PERMISSIONS, need.toTypedArray())
            ContextCompat.getMainExecutor(context.applicationContext).execute {
                try {
                    context.applicationContext.startActivity(intent)
                } catch (ex: Exception) {
                    Logx.e("RuntimePermissionGrant", "startActivity failed", ex)
                }
            }
            true
        } catch (ex: Exception) {
            Logx.e("RuntimePermissionGrant", "launch failed", ex)
            false
        }
    }

    fun needsPermissionResult(
        missing: List<String>,
        prompted: Boolean,
        capability: String? = null,
    ): JSONObject {
        return JSONObject()
            .put("ok", false)
            .put("error", "needs_permission")
            .put("missing", JSONArray(missing))
            .put("prompted", prompted)
            .put(
                "hint",
                if (prompted) {
                    "Approve the permission dialog on the device, then retry the command."
                } else {
                    "Grant runtime permission(s) on the device (Settings → Apps), then retry."
                },
            )
            .apply {
                if (capability != null) put("capability", capability)
            }
    }

    /** POST_NOTIFICATIONS is only required on API 33+. */
    fun notificationPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= 33) {
            arrayOf(android.Manifest.permission.POST_NOTIFICATIONS)
        } else {
            emptyArray()
        }
    }
}
