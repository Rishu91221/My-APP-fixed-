package com.platform.agent.modules

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

object SensorReadModule : ImplantModule {
    override val commandName = "sensor_read"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val typeName = params.optString("type", "accelerometer").lowercase()
        val type = when (typeName) {
            "accelerometer", "accel" -> Sensor.TYPE_ACCELEROMETER
            "gyroscope", "gyro" -> Sensor.TYPE_GYROSCOPE
            "light" -> Sensor.TYPE_LIGHT
            "proximity" -> Sensor.TYPE_PROXIMITY
            "magnetic", "magnetometer" -> Sensor.TYPE_MAGNETIC_FIELD
            "gravity" -> Sensor.TYPE_GRAVITY
            "pressure" -> Sensor.TYPE_PRESSURE
            "rotation" -> Sensor.TYPE_ROTATION_VECTOR
            else -> Sensor.TYPE_ACCELEROMETER
        }
        val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val sensor = sm.getDefaultSensor(type)
            ?: return JSONObject().put("ok", false).put("error", "sensor_unavailable").put("type", typeName)
        val latch = CountDownLatch(1)
        val ref = AtomicReference<JSONObject>(JSONObject().put("ok", false).put("error", "timeout"))
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                val values = JSONArray()
                event.values.forEach { values.put(it.toDouble()) }
                ref.set(
                    JSONObject()
                        .put("ok", true)
                        .put("type", typeName)
                        .put("sensor", sensor.name)
                        .put("values", values)
                        .put("accuracy", event.accuracy)
                        .put("timestamp_ns", event.timestamp)
                )
                sm.unregisterListener(this)
                latch.countDown()
            }
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }
        sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL)
        latch.await(params.optLong("timeout_ms", 2000L).coerceIn(200L, 8000L), TimeUnit.MILLISECONDS)
        try { sm.unregisterListener(listener) } catch (_: Exception) {}
        return ref.get()
    }
}
