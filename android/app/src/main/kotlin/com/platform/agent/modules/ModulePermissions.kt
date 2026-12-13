package com.platform.agent.modules

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.platform.agent.ui.RuntimePermissionGrant
import org.json.JSONObject

/**
 * Shared runtime permission checks + auto-prompt for agent modules.
 * Returns null when allowed, or a structured error JSONObject when denied.
 */
object ModulePermissions {

    fun denied(
        context: Context,
        vararg permissions: String,
        autoPrompt: Boolean = true,
        capability: String? = null,
        retry: (() -> Unit)? = null,
    ): JSONObject? {
        val missing = RuntimePermissionGrant.missing(context, permissions)
        if (missing.isEmpty()) return null

        var prompted = false
        if (autoPrompt) {
            if (retry != null) {
                RuntimePermissionGrant.setPendingAction(retry)
            }
            prompted = RuntimePermissionGrant.requestIfNeeded(context, permissions)
        }
        return RuntimePermissionGrant.needsPermissionResult(missing, prompted, capability)
            .put("error", "permission_denied") // keep legacy key for older dashboard filters
            .put("needs_permission", true)
    }

    fun requireCamera(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.CAMERA, autoPrompt = autoPrompt, capability = "camera", retry = retry)

    fun requireMic(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.RECORD_AUDIO, autoPrompt = autoPrompt, capability = "mic", retry = retry)

    fun requireLocation(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (fine == PackageManager.PERMISSION_GRANTED || coarse == PackageManager.PERMISSION_GRANTED) {
            return null
        }
        return denied(
            context,
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            autoPrompt = autoPrompt,
            capability = "location",
            retry = retry,
        )
    }

    fun requireCallPhone(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.CALL_PHONE, autoPrompt = autoPrompt, capability = "call", retry = retry)

    fun requireSendSms(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.SEND_SMS, autoPrompt = autoPrompt, capability = "sms_send", retry = retry)

    fun requireReadSms(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.READ_SMS, autoPrompt = autoPrompt, capability = "sms_list", retry = retry)

    fun requireReadCallLog(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.READ_CALL_LOG, autoPrompt = autoPrompt, capability = "call_log", retry = retry)

    fun requireReadContacts(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? =
        denied(context, Manifest.permission.READ_CONTACTS, autoPrompt = autoPrompt, capability = "contacts", retry = retry)

    fun requirePostNotifications(context: Context, autoPrompt: Boolean = true, retry: (() -> Unit)? = null): JSONObject? {
        if (Build.VERSION.SDK_INT < 33) return null
        return denied(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
            autoPrompt = autoPrompt,
            capability = "notify_send",
            retry = retry,
        )
    }
}
