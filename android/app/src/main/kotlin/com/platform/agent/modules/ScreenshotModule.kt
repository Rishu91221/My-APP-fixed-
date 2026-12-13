package com.platform.agent.modules

import android.content.Context
import com.platform.agent.core.Logx
import com.platform.agent.ui.ProjectionGrant
import org.json.JSONObject

object ScreenshotModule : ImplantModule {
    override val commandName = "screenshot"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            if (ProjectionGrant.hasGrant()) {
                val result = ScreenCaptureModule.execute(context, params)
                if (result.optBoolean("ok", false)) {
                    return result.put("source", "media_projection")
                }
                // Only treat "no token" as needing a fresh consent. A transient
                // failure (timeout, encoder) should NOT nuke the grant for
                // concurrent callers — let the caller retry.
                val err = result.optString("error")
                Logx.w("ScreenshotModule", "screen_capture failed: $err")
                if (err == "media_projection_null" || err == "media_projection_failed") {
                    ProjectionGrant.clear()
                }
            }

            val autoPrompt = params.optBoolean("auto_prompt_consent", true)
            if (autoPrompt) {
                ProjectionGrant.setPendingAction {
                    try { execute(context, params) } catch (_: Exception) {}
                }
            }
            val prompted = if (autoPrompt) ProjectionGrant.requestConsentIfNeeded(context) else false

            ProjectionGrant.missingConsentResult(prompted)
                .put("error", "needs_media_projection_consent")
                .put("source", "none")
                .put("capability", commandName)
                .put("hint", "Consent required. Approve the dialog to take a screenshot.")
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "screenshot_failed")
        }
    }
}
