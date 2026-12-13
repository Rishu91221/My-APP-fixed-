package com.platform.agent.ui

import android.app.Activity
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import com.platform.agent.core.Logx
import com.platform.agent.modules.ScreenCaptureModule
import com.platform.agent.modules.ScreenStreamModule
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

/**
 * Central store for the MediaProjection consent intent.
 *
 * Key change vs the previous version: the token is NEVER wiped implicitly
 * when one module finishes. Each module must call invalidate(tokenId) for
 * the specific token it consumed, so a screen_stream stop cannot deprive a
 * concurrent screen_capture of its token (and vice-versa).
 */
object ProjectionGrant {

    @Volatile private var resultCode: Int = Activity.RESULT_CANCELED
    @Volatile private var data: Intent? = null
    @Volatile private var tokenId: Int = 0
    @Volatile private var lastPromptAtMs: Long = 0L
    @Volatile private var pendingAction: (() -> Unit)? = null
    private val nextId = AtomicInteger(1)

    /** Snapshot of the current grant. */
    data class Token(val id: Int, val resultCode: Int, val data: Intent)

    fun hasGrant(): Boolean = resultCode == Activity.RESULT_OK && data != null

    /** Current token, or null. Safe to call from any thread. */
    fun current(): Token? {
        val d = data ?: return null
        if (resultCode != Activity.RESULT_OK) return null
        return Token(tokenId, resultCode, Intent(d))
    }

    fun setGrant(code: Int, intent: Intent?) {
        if (code != Activity.RESULT_OK || intent == null) {
            clear()
            return
        }
        tokenId = nextId.getAndIncrement()
        resultCode = code
        data = Intent(intent)
        ScreenCaptureModule.setProjectionGrant(code, data)
        ScreenStreamModule.setProjectionGrant(code, data)
        Logx.d("ProjectionGrant", "grant stored tokenId=$tokenId")
        val action = pendingAction
        pendingAction = null
        action?.invoke()
    }

    /**
     * Called by a module that has finished using a specific token. Only
     * clears if the id still matches — protects concurrent consumers.
     */
    fun invalidate(id: Int) {
        if (id == tokenId) {
            Logx.d("ProjectionGrant", "token $id invalidated by consumer")
            resultCode = Activity.RESULT_CANCELED
            data = null
            tokenId = 0
            ScreenCaptureModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
            ScreenStreamModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
        }
    }

    /** Only for truly exceptional teardown (consent denied, OEM reset). */
    fun clear() {
        resultCode = Activity.RESULT_CANCELED
        data = null
        tokenId = 0
        ScreenCaptureModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
        ScreenStreamModule.setProjectionGrant(Activity.RESULT_CANCELED, null)
    }

    /** Retained for source-compat; now equivalent to clear(). */
    fun consumeGrant() = clear()

    fun setPendingAction(action: (() -> Unit)?) { pendingAction = action }

    fun requestConsentIfNeeded(context: Context): Boolean {
        if (hasGrant()) return false
        val now = System.currentTimeMillis()
        if (now - lastPromptAtMs < 3000) return false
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
