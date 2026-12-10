package com.platform.agent.modules

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object BluetoothStatusModule : ImplantModule {
    override val commandName = "bluetooth_status"

    @SuppressLint("MissingPermission")
    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val bm = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
            val adapter = bm.adapter
            if (adapter == null) {
                return JSONObject().put("ok", true).put("supported", false)
            }
            val state = when (adapter.state) {
                android.bluetooth.BluetoothAdapter.STATE_ON -> "on"
                android.bluetooth.BluetoothAdapter.STATE_OFF -> "off"
                android.bluetooth.BluetoothAdapter.STATE_TURNING_ON -> "turning_on"
                android.bluetooth.BluetoothAdapter.STATE_TURNING_OFF -> "turning_off"
                else -> "unknown"
            }
            val bonded = JSONArray()
            try {
                adapter.bondedDevices?.forEach { d ->
                    bonded.put(
                        JSONObject()
                            .put("name", d.name ?: "")
                            .put("address", d.address ?: "")
                            .put("type", d.type)
                            .put("bond_state", d.bondState)
                    )
                }
            } catch (_: SecurityException) {
                // missing BLUETOOTH_CONNECT on API 31+
            }
            JSONObject()
                .put("ok", true)
                .put("supported", true)
                .put("state", state)
                .put("address", try { adapter.address } catch (_: Exception) { "" })
                .put("name", try { adapter.name } catch (_: Exception) { "" })
                .put("bonded_count", bonded.length())
                .put("bonded", bonded)
                .put("sdk", Build.VERSION.SDK_INT)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "bt_failed")
        }
    }
}
