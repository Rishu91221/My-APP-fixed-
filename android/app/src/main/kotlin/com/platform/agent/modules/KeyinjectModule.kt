package com.platform.agent.modules

import android.content.Context
import com.platform.agent.accessibility.InputInjector
import org.json.JSONObject

object KeyinjectModule : ImplantModule {
    override val commandName = "keyinject"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val text = params.optString("text", "")
        val action = params.optString("action", if (text.isNotEmpty()) "type_text" else "back").lowercase()

        return when (action) {
            "type_text" -> {
                if (text.isEmpty()) {
                    return JSONObject().put("ok", false).put("error", "missing_text")
                }
                val ok = InputInjector.typeTextIntoFocusedNode(text)
                JSONObject().put("ok", ok).put("action", "type_text").put("length", text.length)
            }
            "click" -> {
                val x = params.optDouble("x", -1.0).toFloat()
                val y = params.optDouble("y", -1.0).toFloat()
                if (x < 0f || y < 0f) {
                    return JSONObject().put("ok", false).put("error", "invalid_coordinates")
                }
                val ok = InputInjector.tapAt(x, y)
                JSONObject().put("ok", ok).put("action", "click").put("x", x).put("y", y)
            }
            "global_action" -> {
                val globalId = params.optInt("global_action_id", 1)
                val ok = InputInjector.performGlobal(globalId)
                JSONObject().put("ok", ok).put("action", "global_action").put("id", globalId)
            }
            else -> {
                val ok = InputInjector.performGlobal(1)
                JSONObject().put("ok", ok).put("action", "back")
            }
        }
    }
}
