package com.platform.agent.crypto

import org.json.JSONObject

// Wire format of backend RatchetMessage: {counter, nonce_b64, ciphertext_b64}.
object EnvelopeCodec {
    data class RatchetEnvelope(
        val counter: Long,
        val nonceBase64: String,
        val ciphertextBase64: String
    ) {
        fun toJson(): JSONObject =
            JSONObject()
                .put("counter", counter)
                .put("nonce_b64", nonceBase64)
                .put("ciphertext_b64", ciphertextBase64)
    }

    fun encode(envelope: RatchetEnvelope): String = envelope.toJson().toString()

    fun decode(rawJson: String): RatchetEnvelope = fromJsonObject(JSONObject(rawJson))

    fun fromJsonObject(obj: JSONObject): RatchetEnvelope =
        RatchetEnvelope(
            counter = obj.getLong("counter"),
            nonceBase64 = obj.getString("nonce_b64"),
            ciphertextBase64 = obj.getString("ciphertext_b64")
        )
}
