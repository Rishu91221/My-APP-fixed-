package com.platform.agent.modules

import android.content.Context
import com.platform.agent.ui.ProjectionGrant
import org.json.JSONObject

object ScreenshotModule : ImplantModule {
    override val commandName = "screenshot"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
        // Prefer the shared grant registry so stream/capture/screenshot stay synchronized.
        if (ProjectionGrant.hasGrant() || ScreenCaptureModule.hasGrant()) {
            // Ensure both modules see the same grant tokens.
            if (ProjectionGrant.hasGrant() && !ScreenCaptureModule.hasGrant()) {
                ScreenCaptureModule.setProjectionGrant(ProjectionGrant.resultCode(), ProjectionGrant.data())
            }
            val projectionResult = ScreenCaptureModule.execute(context, params)
            if (projectionResult.optBoolean("ok", false)) {
                return projectionResult.put("source", "media_projection")
            }
            // Grant may have been single-use and consumed. Clear and re-prompt.
            val err = projectionResult.optString("error", "")
            if (err.contains("media_projection") || err.contains("SecurityException") || err.contains("null")) {
                ProjectionGrant.clear()
                ScreenCaptureModule.setProjectionGrant(android.app.Activity.RESULT_CANCELED, null)
            } else {
                return projectionResult.put("source", "media_projection")
            }
        }

        val autoPrompt = params.optBoolean("auto_prompt_consent", true)
        if (autoPrompt) {
            ProjectionGrant.setPendingAction {
                try {
                    // After user accepts, retry once.
                    execute(context, params)
                } catch (_: Exception) {
                }
            }
        }
        val prompted = if (autoPrompt) ProjectionGrant.requestConsentIfNeeded(context) else false
        return ProjectionGrant.missingConsentResult(prompted)
            .put("error", "needs_media_projection_consent")
            .put("source", "none")
            .put("capability", commandName)
            .put(
                "hint",
                if (prompted) {
                    "Screen capture consent dialog was shown on the device. Approve it, then re-run screenshot."
                } else {
                    "No MediaProjection consent. Unlock the device and re-run screenshot (auto_prompt_consent=true)."
                }
            )
    
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "screenshot_failed")
        }
    }
}
