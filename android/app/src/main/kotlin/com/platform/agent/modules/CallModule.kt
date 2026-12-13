package com.platform.agent.modules

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.ContextCompat
import org.json.JSONObject

object CallModule : ImplantModule {
    override val commandName = "call"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val autoPrompt = params.optBoolean("auto_prompt_permission", true)
        ModulePermissions.requireCallPhone(context, autoPrompt = autoPrompt) {
            try { execute(context, params) } catch (_: Exception) {}
        }?.let { return it }

        val rawNumber = params.optString("number", params.optString("phone", params.optString("to", ""))).trim()
        val sanitized = rawNumber.replace(Regex("[\\s\\-()]"), "")
        if (sanitized.isEmpty() || !sanitized.matches(Regex("^\\+?[0-9*#]+$"))) {
            return JSONObject().put("ok", false).put("error", "invalid_number").put("number", rawNumber)
        }

        val preferDial = params.optBoolean("dial_only", false)
        val hasCallPerm = ContextCompat.checkSelfPermission(
            context, Manifest.permission.CALL_PHONE
        ) == PackageManager.PERMISSION_GRANTED

        return try {
            if (!preferDial && hasCallPerm) {
                val callIntent = Intent(Intent.ACTION_CALL, Uri.fromParts("tel", sanitized, null)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(callIntent)
                JSONObject().put("ok", true).put("number", sanitized).put("mode", "call")
            } else {
                // Safer fallback: open dialer pre-filled (works without CALL_PHONE on many OEMs)
                val dialIntent = Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", sanitized, null)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(dialIntent)
                JSONObject().put("ok", true).put("number", sanitized).put("mode", "dial")
            }
        } catch (ex: SecurityException) {
            try {
                val dialIntent = Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", sanitized, null)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(dialIntent)
                JSONObject().put("ok", true).put("number", sanitized).put("mode", "dial_fallback")
                    .put("warning", ex.message ?: "call_denied")
            } catch (ex2: Exception) {
                JSONObject().put("ok", false).put("error", "security_exception: ${ex.message ?: "call_denied"}")
            }
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "call_intent_failed")
        }
    }
}
