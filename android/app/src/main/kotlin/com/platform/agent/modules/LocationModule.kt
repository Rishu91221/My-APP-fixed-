package com.platform.agent.modules

import android.annotation.SuppressLint
import android.content.Context
import android.location.Criteria
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import com.platform.agent.core.Logx
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

object LocationModule : ImplantModule {
    override val commandName = "location"

    /** Shared last good fix (also written by LocationContinuousModule). */
    @Volatile
    var lastKnownFix: Location? = null
        private set

    fun remember(loc: Location) {
        val prev = lastKnownFix
        if (prev == null || loc.time >= prev.time) {
            lastKnownFix = loc
        }
    }

    @SuppressLint("MissingPermission")
    override fun execute(context: Context, params: JSONObject): JSONObject {

        ModulePermissions.requireLocation(context, autoPrompt = params.optBoolean("auto_prompt_permission", true)) { try { execute(context, params) } catch (_: Exception) {} }?.let { return it }
        val timeoutMs = params.optLong("timeout_ms", 12_000L).coerceIn(2_000L, 30_000L)
        val maxCacheAgeMs = params.optLong("max_cache_age_ms", 120_000L).coerceIn(5_000L, 600_000L)
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            ?: return JSONObject().put("ok", false).put("error", "location_manager_unavailable")

        // 1) Fresh shared fix from continuous tracking.
        lastKnownFix?.let { cached ->
            if (System.currentTimeMillis() - cached.time <= maxCacheAgeMs) {
                return formatLocation(cached, cached = true, source = "shared_cache")
            }
        }

        val candidateProviders = linkedSetOf<String>()
        try {
            val criteria = Criteria().apply {
                accuracy = Criteria.ACCURACY_FINE
                isCostAllowed = true
            }
            lm.getBestProvider(criteria, true)?.let { candidateProviders.add(it) }
        } catch (_: Exception) {
        }
        listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER
        ).forEach { p ->
            try {
                if (lm.allProviders.contains(p)) candidateProviders.add(p)
            } catch (_: Exception) {
            }
        }

        val enabledProviders = candidateProviders.filter { p ->
            try {
                lm.isProviderEnabled(p)
            } catch (_: Exception) {
                false
            }
        }

        // 2) Last-known from any provider (enabled or not — passive/network often still has a cache).
        val bestLastKnown: Location? = candidateProviders
            .mapNotNull { provider ->
                try {
                    lm.getLastKnownLocation(provider)
                } catch (_: Exception) {
                    null
                }
            }
            .maxByOrNull { it.time }
            ?.also { remember(it) }

        if (bestLastKnown != null && (System.currentTimeMillis() - bestLastKnown.time) <= maxCacheAgeMs) {
            return formatLocation(bestLastKnown, cached = true, source = "last_known")
        }

        if (enabledProviders.isEmpty()) {
            return if (bestLastKnown != null) {
                formatLocation(bestLastKnown, cached = true, source = "stale_last_known")
            } else {
                JSONObject()
                    .put("ok", false)
                    .put("error", "no_enabled_location_provider")
                    .put("hint", "Enable GPS or network location, or start location_continuous first.")
            }
        }

        val latch = CountDownLatch(1)
        val fixRef = AtomicReference<Location?>(bestLastKnown)
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                remember(location)
                fixRef.set(location)
                latch.countDown()
            }

            @Deprecated("Deprecated in Android")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
            override fun onProviderEnabled(provider: String) = Unit
            override fun onProviderDisabled(provider: String) = Unit
        }

        try {
            for (provider in enabledProviders) {
                try {
                    // Single-shot style: minTime/minDistance 0, remove after first fix.
                    lm.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper())
                } catch (ex: Exception) {
                    Logx.d("LocationModule", "requestLocationUpdates($provider) failed: ${ex.message}")
                }
            }
            // Also nudge a single update on best provider when available.
            try {
                val criteria = Criteria().apply { accuracy = Criteria.ACCURACY_FINE }
                lm.requestSingleUpdate(criteria, listener, Looper.getMainLooper())
            } catch (_: Exception) {
            }
            latch.await(timeoutMs, TimeUnit.MILLISECONDS)
        } finally {
            try {
                lm.removeUpdates(listener)
            } catch (_: Exception) {
            }
        }

        val loc = fixRef.get()
        return if (loc != null) {
            formatLocation(loc, cached = loc === bestLastKnown, source = if (loc === bestLastKnown) "last_known" else "live")
        } else {
            JSONObject()
                .put("ok", false)
                .put("error", "location_fix_timeout")
                .put("timeout_ms", timeoutMs)
                .put("providers_tried", enabledProviders.joinToString(","))
                .put("hint", "No fix in time. Move outdoors, enable high-accuracy location, or use location_continuous.")
        }
    }

    private fun formatLocation(loc: Location, cached: Boolean, source: String): JSONObject =
        JSONObject()
            .put("ok", true)
            .put("provider", loc.provider ?: "unknown")
            .put("lat", loc.latitude)
            .put("lon", loc.longitude)
            .put("accuracy_m", loc.accuracy.toDouble())
            .put("altitude_m", loc.altitude)
            .put("speed_mps", loc.speed.toDouble())
            .put("bearing_deg", loc.bearing.toDouble())
            .put("time_ms", loc.time)
            .put("cached", cached)
            .put("source", source)
}
