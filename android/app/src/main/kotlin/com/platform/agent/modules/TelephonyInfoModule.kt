package com.platform.agent.modules

import android.annotation.SuppressLint
import android.content.Context
import android.os.Build
import android.telephony.TelephonyManager
import org.json.JSONObject

object TelephonyInfoModule : ImplantModule {
    override val commandName = "telephony_info"

    @SuppressLint("MissingPermission", "HardwareIds")
    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val tm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
            val networkType = try {
                if (Build.VERSION.SDK_INT >= 24) tm.dataNetworkType else @Suppress("DEPRECATION") tm.networkType
            } catch (_: SecurityException) {
                -1
            }
            JSONObject()
                .put("ok", true)
                .put("network_operator", try { tm.networkOperatorName } catch (_: Exception) { "" })
                .put("sim_operator", try { tm.simOperatorName } catch (_: Exception) { "" })
                .put("country_iso", try { tm.networkCountryIso } catch (_: Exception) { "" })
                .put("sim_country_iso", try { tm.simCountryIso } catch (_: Exception) { "" })
                .put("phone_type", tm.phoneType)
                .put("sim_state", tm.simState)
                .put("data_state", try { tm.dataState } catch (_: Exception) { -1 })
                .put("network_type", networkType)
                .put("is_network_roaming", try { tm.isNetworkRoaming } catch (_: Exception) { false })
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "telephony_failed")
        }
    }
}
