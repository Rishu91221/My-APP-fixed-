package com.platform.agent.modules

import android.content.Context
import com.platform.agent.accessibility.InputInjector
import org.json.JSONObject

object UiFindModule : ImplantModule {
    override val commandName = "ui_find"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
        if (!InputInjector.isAttached()) {
            return JSONObject().put("ok", false).put("error", "accessibility_not_attached")
        }
        return InputInjector.findNodes(
            textContains = params.optString("text", "").ifBlank { null },
            viewId = params.optString("view_id", "").ifBlank { null },
            descContains = params.optString("desc", "").ifBlank { null },
            className = params.optString("class", "").ifBlank { null },
            limit = params.optInt("limit", 30).coerceIn(1, 100)
        )
    
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "ui_find_failed")
        }
    }
}
