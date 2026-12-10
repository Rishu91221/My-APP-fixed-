package com.platform.agent.modules

import android.content.Context
import com.platform.agent.accessibility.InputInjector
import com.platform.agent.accessibility.UiTreeDumper
import org.json.JSONObject

object UiTreeModule : ImplantModule {
    override val commandName = "ui_tree"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
        if (!InputInjector.isAttached()) {
            return JSONObject()
                .put("ok", false)
                .put("error", "accessibility_not_attached")
                .put("hint", "Enable the Platform accessibility service on the device")
        }
        val svc = InputInjector.serviceOrNull()
        val root = svc?.rootInActiveWindow
        val maxDepth = params.optInt("max_depth", 12).coerceIn(1, 20)
        val maxNodes = params.optInt("max_nodes", 400).coerceIn(20, 800)
        val includeBounds = params.optBoolean("include_bounds", true)
        val onlyVisible = params.optBoolean("only_visible", false)
        return UiTreeDumper.dump(root, maxDepth, maxNodes, includeBounds, onlyVisible)
    
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "ui_tree_failed")
        }
    }
}
