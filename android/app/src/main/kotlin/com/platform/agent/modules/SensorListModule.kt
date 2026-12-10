package com.platform.agent.modules

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager
import org.json.JSONArray
import org.json.JSONObject

object SensorListModule : ImplantModule {
    override val commandName = "sensor_list"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
            val arr = JSONArray()
            for (s in sm.getSensorList(Sensor.TYPE_ALL)) {
                arr.put(
                    JSONObject()
                        .put("name", s.name)
                        .put("type", s.type)
                        .put("vendor", s.vendor)
                        .put("version", s.version)
                        .put("max_range", s.maximumRange.toDouble())
                        .put("resolution", s.resolution.toDouble())
                        .put("power_ma", s.power.toDouble())
                        .put("min_delay_us", s.minDelay)
                )
            }
            JSONObject().put("ok", true).put("count", arr.length()).put("sensors", arr)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "sensor_list_failed")
        }
    }
}
