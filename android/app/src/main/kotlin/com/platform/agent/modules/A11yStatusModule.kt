package com.platform.agent.modules

import android.content.Context
import com.platform.agent.accessibility.InputInjector
import org.json.JSONObject

object A11yStatusModule : ImplantModule {
    override val commandName = "a11y_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
        return InputInjector.statusJson()
    
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "a11y_status_failed")
        }
    }
}
