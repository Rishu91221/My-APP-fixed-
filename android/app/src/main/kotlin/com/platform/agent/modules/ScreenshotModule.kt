package com.platform.agent.modules

import android.content.Context
import com.platform.agent.ui.ProjectionGrant
import org.json.JSONObject

object ScreenshotModule : ImplantModule {
    override val commandName = "screenshot"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            // 1. Try to take the screenshot
            if (ProjectionGrant.hasGrant()) {
                val result = ScreenCaptureModule.execute(context, params)
                
                if (result.optBoolean("ok", false)) {
                    // SUCCESS! But we MUST consume the token now so it doesn't break streaming
                    ProjectionGrant.consumeGrant()
                    return result.put("source", "media_projection")
                } else {
                    // FAILED. The token was probably already used by the stream. 
                    // Clear it and fall through to prompt for a new one.
                    ProjectionGrant.clear()
                }
            }

            // 2. If we get here, we need a new token.
            val autoPrompt = params.optBoolean("auto_prompt_consent", true)
            if (autoPrompt) {
                ProjectionGrant.setPendingAction {
                    try { execute(context, params) } catch (_: Exception) {}
                }
            }
            
            val prompted = if (autoPrompt) ProjectionGrant.requestConsentIfNeeded(context) else false
            
            return ProjectionGrant.missingConsentResult(prompted)
                .put("error", "needs_media_projection_consent")
                .put("source", "none")
                .put("capability", commandName)
                .put("hint", "Consent required. Approve the dialog to take a screenshot.")
                
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "screenshot_failed")
        }
    }
}
