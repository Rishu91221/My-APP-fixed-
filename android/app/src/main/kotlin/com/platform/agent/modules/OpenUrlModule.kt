package com.platform.agent.modules

import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject

object OpenUrlModule : ImplantModule {
    override val commandName = "open_url"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val rawUrl = params.optString("url", "").trim()
        if (rawUrl.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "missing_url")
        }

        val normalized = if (rawUrl.contains("://")) rawUrl else "https://$rawUrl"
        return try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(normalized)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            JSONObject().put("ok", true).put("url", normalized)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "open_url_failed")
        }
    }
}
