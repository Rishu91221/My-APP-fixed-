package com.platform.agent.modules

import android.content.Context
import android.content.pm.PackageManager
import org.json.JSONArray
import org.json.JSONObject

object FeatureListModule : ImplantModule {
    override val commandName = "feature_list"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val pm = context.packageManager
            val features = pm.systemAvailableFeatures
            val arr = JSONArray()
            val limit = params.optInt("limit", 200).coerceIn(20, 500)
            for ((idx, f) in features.withIndex()) {
                if (idx >= limit) break
                arr.put(
                    JSONObject()
                        .put("name", f.name ?: "")
                        .put("req_gl_es", f.reqGlEsVersion)
                )
            }
            JSONObject().put("ok", true).put("count", arr.length()).put("features", arr)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "feature_list_failed")
        }
    }
}
