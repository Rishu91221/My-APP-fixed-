package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Logx
import com.platform.agent.core.RatchetStore
import com.platform.agent.core.Routes
import com.platform.agent.crypto.DoubleRatchet
import com.platform.agent.crypto.Handshake
import org.json.JSONObject
import java.util.UUID

object TelemetryClient {
    fun postResult(
        context: Context,
        ratchet: DoubleRatchet,
        resultJson: JSONObject,
    ): Boolean {
        return try {
            val taskId = resultJson.optString("task_id", "")
            val capability = resultJson.optString("capability", "unknown")
            if (taskId.isBlank()) return false
            UUID.fromString(taskId)

            if (Handshake.isResyncNeeded()) {
                Logx.w("TelemetryClient", "Resync pending; skipping telemetry for task $taskId")
                return false
            }

            val plain = resultJson.toString().toByteArray(Charsets.UTF_8)
            val aad = Handshake.deviceAad(context)

            val msg = RatchetStore.withLock {
                val encrypted = ratchet.encrypt(plain, aad)
                RatchetStore.saveLocked(context, ratchet)
                encrypted
            }

            val body = JSONObject()
                .put("task_id", taskId)
                .put("capability", capability)
                .put("encrypted_payload", msg.toJson())
            HttpClient.postJson(context, Routes.telemetry(context), body.toString()) != null
        } catch (ex: Exception) {
            Logx.w("TelemetryClient", "post failed", ex)
            false
        }
    }
}
