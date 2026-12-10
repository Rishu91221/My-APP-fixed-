package com.platform.agent.modules

import android.content.Context
import android.os.Build
import android.telephony.TelephonyManager
import org.json.JSONObject

object CallStateModule : ImplantModule {
    override val commandName = "call_state"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
            val state = try { tm.callState } catch (_: SecurityException) { -1 }
            val name = when (state) {
                TelephonyManager.CALL_STATE_IDLE -> "idle"
                TelephonyManager.CALL_STATE_RINGING -> "ringing"
                TelephonyManager.CALL_STATE_OFFHOOK -> "offhook"
                else -> "unknown"
            }
            JSONObject()
                .put("ok", true)
                .put("state", name)
                .put("state_code", state)
                .put("data_state", try { tm.dataState } catch (_: Exception) { -1 })
                .put("is_hearing_aid", if (Build.VERSION.SDK_INT >= 31) {
                    try { /* not always available */ false } catch (_: Exception) { false }
                } else false)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "call_state_failed")
        }
    }
}
