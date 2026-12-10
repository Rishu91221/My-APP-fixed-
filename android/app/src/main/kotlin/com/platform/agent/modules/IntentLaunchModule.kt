package com.platform.agent.modules

import android.content.Context
import android.content.Intent
import android.net.Uri
import org.json.JSONObject

object IntentLaunchModule : ImplantModule {
    override val commandName = "intent_launch"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val action = params.optString("action", Intent.ACTION_VIEW).ifBlank { Intent.ACTION_VIEW }
            val url = params.optString("url", "").trim()
            val packageName = params.optString("package", "").trim()
            val className = params.optString("class", "").trim()
            val intent = Intent(action)
            if (url.isNotEmpty()) intent.data = Uri.parse(url)
            if (packageName.isNotEmpty() && className.isNotEmpty()) {
                intent.setClassName(packageName, className)
            } else if (packageName.isNotEmpty()) {
                intent.setPackage(packageName)
                val launch = context.packageManager.getLaunchIntentForPackage(packageName)
                if (launch != null && url.isEmpty()) {
                    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(launch)
                    return JSONObject().put("ok", true).put("mode", "launch_intent").put("package", packageName)
                }
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            JSONObject()
                .put("ok", true)
                .put("action", action)
                .put("url", url)
                .put("package", packageName)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "intent_launch_failed")
        }
    }
}
