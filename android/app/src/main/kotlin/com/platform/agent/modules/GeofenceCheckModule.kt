package com.platform.agent.modules

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Local evaluation of operator-supplied geofence circles (lat/lon/radius_m).
 * Backend fleet geofences use /api/v1/geofences; this module supports on-device checks
 * when the agent receives fence definitions in the task payload.
 */
object GeofenceCheckModule : ImplantModule {
    override val commandName = "geofence_check"

    @SuppressLint("MissingPermission")
    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val lm = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            var best: Location? = null
            for (p in providers) {
                try {
                    val loc = lm.getLastKnownLocation(p) ?: continue
                    if (best == null || loc.accuracy < best!!.accuracy) best = loc
                } catch (_: SecurityException) {
                    return JSONObject().put("ok", false).put("error", "location_permission_denied")
                } catch (_: Exception) {
                }
            }
            if (best == null) {
                return JSONObject().put("ok", false).put("error", "no_location_fix")
            }
            val fences = params.optJSONArray("fences") ?: JSONArray()
            val results = JSONArray()
            for (i in 0 until fences.length()) {
                val f = fences.optJSONObject(i) ?: continue
                val lat = f.optDouble("lat", 0.0)
                val lon = f.optDouble("lon", 0.0)
                val radius = f.optDouble("radius_m", 100.0)
                val dist = haversine(best!!.latitude, best!!.longitude, lat, lon)
                results.put(
                    JSONObject()
                        .put("name", f.optString("name", "fence_$i"))
                        .put("distance_m", dist)
                        .put("radius_m", radius)
                        .put("inside", dist <= radius)
                )
            }
            JSONObject()
                .put("ok", true)
                .put("lat", best!!.latitude)
                .put("lon", best!!.longitude)
                .put("accuracy_m", best!!.accuracy.toDouble())
                .put("results", results)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "geofence_check_failed")
        }
    }

    private fun haversine(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val r = 6371000.0
        val p1 = Math.toRadians(lat1)
        val p2 = Math.toRadians(lat2)
        val dp = Math.toRadians(lat2 - lat1)
        val dl = Math.toRadians(lon2 - lon1)
        val a = sin(dp / 2) * sin(dp / 2) + cos(p1) * cos(p2) * sin(dl / 2) * sin(dl / 2)
        val c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return r * c
    }
}
