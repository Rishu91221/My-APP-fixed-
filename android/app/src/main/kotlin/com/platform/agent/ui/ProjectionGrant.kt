package com.platform.agent.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import com.platform.agent.core.Logx
import com.platform.agent.modules.ScreenCaptureModule
import com.platform.agent.modules.ScreenStreamModule
import org.json.JSONObject

object ProjectionGrant {
    @Volatile private var resultCode: Int = Activity.RESULT_CANCELED
    @Volatile private var data: Intent? = null
    @Volatile private var lastPromptAtMs: Long = 0L
    @Volatile private var pendingAction: (() -> Unit)? = null

    fun hasGrant(): Boolean = resultCode == Activity.RESULT_OK && data != null

    fun setGrant(code: Int, intent: Intent?) {
        resultCode = code
        data = intent
        ScreenCaptureModule.setProjectionGrant(code, intent)
        ScreenStreamModule.setProjectionGrant(code, intent)
        val action = pendingAction
        pendingAction = null
        action?.invoke()
    }

    fun resultCode(): Int = resultCode
    fun data(): Intent? = data

    /** 
     * Consumes the grant after it has been successfully used.
     * Android tokens are single-use, so we must clear it to force a new prompt later.
     */
    fun consumeGrant() {
        resultCode = Activity.RESULT_CANCELED
        data = null
        ScreenCaptureModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
        ScreenStreamModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
    }

    fun clear() {
        resultCode = Activity.RESULT_CANCELED
        data = null
        ScreenCaptureModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
        ScreenStreamModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
    }

    fun setPendingAction(action: (() -> Unit)?) { pendingAction = action }

    fun requestConsentIfNeeded(context: Context): Boolean {
        if (hasGrant()) return false
        val now = System.currentTimeMillis()
        if (now - lastPromptAtMs < 5000) return false
        lastPromptAtMs = now
        return try {
            val intent = Intent(context.applicationContext, ProjectionConsentActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            ContextCompat.getMainExecutor(context.applicationContext).execute {
                try { context.applicationContext.startActivity(intent) }
                catch (ex: Exception) { Logx.e("ProjectionGrant", "startActivity failed", ex) }
            }
            true
        } catch (ex: Exception) {
            Logx.e("ProjectionGrant", "launch failed", ex)
            false
        }
    }

    fun missingConsentResult(prompted: Boolean) = JSONObject()
        .put("ok", false)
        .put("error", "needs_media_projection_consent")
        .put("consent_prompted", prompted)
        .put("hint", if (prompted) "Unlock phone and accept screen capture prompt." else "Unlock device and retry.")
}
