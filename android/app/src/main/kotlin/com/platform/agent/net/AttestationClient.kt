package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.Logx
import com.platform.agent.core.Routes
import com.platform.agent.security.SecurityGuard
import org.json.JSONObject

/**
 * Posts local integrity signals to /api/v1/attestation/verify.
 * Play Integrity token can be attached later when Play Console is configured.
 */
object AttestationClient {
    fun report(context: Context, playIntegrityToken: String? = null): Boolean {
        return try {
            val report = SecurityGuard.evaluate(context)
            val body = JSONObject()
                .put("rooted", report.rooted)
                .put("emulator", report.emulator)
                .put("debugger", report.debugger)
                .put("signature_ok", report.signatureOk)
                .put("jailbroken", report.jailbroken)
            if (!playIntegrityToken.isNullOrBlank()) {
                body.put("play_integrity_token", playIntegrityToken)
            }
            HttpClient.postJson(context, Routes.attestation(context), body.toString()) != null
        } catch (ex: Exception) {
            Logx.w("AttestationClient", "report failed", ex)
            false
        }
    }
}
