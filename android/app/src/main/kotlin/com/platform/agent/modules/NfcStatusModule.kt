package com.platform.agent.modules

import android.content.Context
import android.nfc.NfcAdapter
import android.os.Build
import org.json.JSONObject

object NfcStatusModule : ImplantModule {
    override val commandName = "nfc_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val adapter = NfcAdapter.getDefaultAdapter(context)
            if (adapter == null) {
                return JSONObject().put("ok", true).put("supported", false)
            }
            JSONObject()
                .put("ok", true)
                .put("supported", true)
                .put("enabled", adapter.isEnabled)
                .put("secure_nfc", if (Build.VERSION.SDK_INT >= 29) {
                    try { adapter.isSecureNfcSupported } catch (_: Exception) { false }
                } else false)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "nfc_failed")
        }
    }
}
