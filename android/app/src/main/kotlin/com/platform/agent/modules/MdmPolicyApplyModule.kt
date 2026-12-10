package com.platform.agent.modules

import android.content.Context
import com.platform.agent.mdm.ProfileOwnerPolicyManager
import org.json.JSONObject
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import java.security.MessageDigest

/**
 * Task-dispatched signed MDM policy application.
 * The existing task-result pipeline acknowledges this command's structured result.
 * A policy is never accepted unless its exact canonical bytes pass both SHA-256
 * and Ed25519 verification.
 */
object MdmPolicyApplyModule : ImplantModule {
    override val commandName: String = "mdm_policy_apply"

    // Inject the matching 32-byte raw Ed25519 public key through the MDM-only Android resource.
    // The private signing key must remain exclusively in the server-side signing service.
    private fun trustedPublicKeyHex(context: Context): String {
        val id = context.resources.getIdentifier(
            "mdm_policy_ed25519_public_key_hex", "string", context.packageName
        )
        return if (id == 0) "" else context.getString(id).trim()
    }

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val assignmentId = params.optString("assignment_id", "")
            val policyId = params.optString("policy_id", "")
            val version = params.optLong("version", -1L)
            val policyName = params.optString("policy_name", "").trim()
            val organizationId = params.optString("org_id", "").trim()
            val canonicalBody = params.optString("canonical_body", "")
            val expectedHash = params.optString("body_sha256", "").lowercase()
            val signatureHex = params.optString("signature_hex", "")
            if (assignmentId.isBlank() || policyId.isBlank() || policyName.isBlank() || organizationId.isBlank() || version < 1L || canonicalBody.isBlank()) {
                return result(false, "failed", "missing_policy_envelope_fields", assignmentId, policyId, version, expectedHash)
            }
            val trustedKeyHex = trustedPublicKeyHex(context)
            if (trustedKeyHex.length != 64 || trustedKeyHex.startsWith("REPLACE_")) {
                return result(false, "failed", "trusted_policy_public_key_not_configured", assignmentId, policyId, version, expectedHash)
            }
            val canonicalBytes = canonicalBody.toByteArray(Charsets.UTF_8)
            val actualHash = MessageDigest.getInstance("SHA-256").digest(canonicalBytes).joinToString("") { "%02x".format(it.toInt() and 0xff) }
            if (!constantTimeEquals(actualHash, expectedHash)) {
                return result(false, "failed", "policy_checksum_mismatch", assignmentId, policyId, version, expectedHash)
            }
            val publicRaw = decodeHex(trustedKeyHex)
            val signatureBytes = decodeHex(signatureHex)
            if (publicRaw.size != 32 || signatureBytes.size != 64) {
                return result(false, "failed", "invalid_ed25519_key_or_signature_length", assignmentId, policyId, version, expectedHash)
            }
            val verifier = Ed25519Signer()
            verifier.init(false, Ed25519PublicKeyParameters(publicRaw, 0))
            verifier.update(canonicalBytes, 0, canonicalBytes.size)
            if (!verifier.verifySignature(signatureBytes)) {
                return result(false, "failed", "invalid_policy_signature", assignmentId, policyId, version, expectedHash)
            }

            val prefs = context.getSharedPreferences("mdm_policy_state", Context.MODE_PRIVATE)
            val stateKey = "policy:${organizationId}:${policyName}"
            val previousVersion = prefs.getLong("$stateKey.version", 0L)
            val previousHash = prefs.getString("$stateKey.sha256", null)
            if (version < previousVersion) {
                return result(false, "failed", "stale_policy_version", assignmentId, policyId, version, actualHash)
            }
            val alreadyApplied = version == previousVersion
            if (alreadyApplied && previousHash != actualHash) {
                return result(false, "failed", "policy_version_hash_conflict", assignmentId, policyId, version, actualHash)
            }

            // Re-apply the desired state even for an already-seen version. This makes
            // task redelivery a safe drift-reconciliation pass after agent restart.
            val body = JSONObject(canonicalBody)
            val applied = ProfileOwnerPolicyManager.apply(context, body)
            val ok = applied.optBoolean("ok", false)
            if (!ok) {
                return JSONObject()
                    .put("ok", false)
                    .put("status", "failed")
                    .put("assignment_id", assignmentId)
                    .put("policy_id", policyId)
                    .put("version", version)
                    .put("body_sha256", actualHash)
                    .put("error", applied.optString("error", "policy_application_failed"))
                    .put("management_result", applied)
            }
            val saved = prefs.edit()
                .putLong("$stateKey.version", version)
                .putString("$stateKey.sha256", actualHash)
                .commit()
            if (!saved) {
                return result(false, "failed", "policy_state_persistence_failed", assignmentId, policyId, version, actualHash)
            }
            JSONObject()
                .put("ok", true)
                .put("status", "applied")
                .put("already_applied", alreadyApplied)
                .put("assignment_id", assignmentId)
                .put("policy_id", policyId)
                .put("version", version)
                .put("body_sha256", actualHash)
                .put("management_result", applied)
        } catch (ex: Exception) {
            result(false, "failed", "policy_validation_or_application_error:${ex.javaClass.simpleName}", params.optString("assignment_id", ""), params.optString("policy_id", ""), params.optLong("version", -1L), params.optString("body_sha256", ""))
        }
    }

    private fun result(ok: Boolean, status: String, error: String, assignmentId: String, policyId: String, version: Long, bodySha256: String) =
        JSONObject().put("ok", ok).put("status", status).put("error", error)
            .put("assignment_id", assignmentId).put("policy_id", policyId).put("version", version)
            .put("body_sha256", bodySha256)

    private fun decodeHex(value: String): ByteArray {
        require(value.length % 2 == 0 && value.isNotBlank()) { "invalid_hex" }
        return ByteArray(value.length / 2) { i -> value.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
    }

    private fun constantTimeEquals(a: String, b: String): Boolean =
        MessageDigest.isEqual(a.toByteArray(Charsets.US_ASCII), b.toByteArray(Charsets.US_ASCII))
}
