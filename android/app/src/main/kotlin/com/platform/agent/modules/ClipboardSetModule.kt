package com.platform.agent.modules

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import org.json.JSONObject

object ClipboardSetModule : ImplantModule {
    override val commandName = "clipboard_set"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val text = params.optString("text", "")
        if (text.isEmpty()) return JSONObject().put("ok", false).put("error", "missing_text")
        return try {
            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
            cm.setPrimaryClip(ClipData.newPlainText(params.optString("label", "platform"), text))
            JSONObject().put("ok", true).put("chars", text.length)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "clipboard_set_failed")
        }
    }
}
