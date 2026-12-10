package com.platform.agent.modules

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Shared runtime permission checks for media / location modules.
 * Returns null when allowed, or a structured error JSONObject when denied.
 */
object ModulePermissions {
    fun denied(context: Context, vararg permissions: String): JSONObject? {
        val missing = permissions.filter {
            ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isEmpty()) return null
        return JSONObject()
            .put("ok", false)
            .put("error", "permission_denied")
            .put("missing", missing.joinToString(","))
            .put("hint", "Grant the missing runtime permission(s) on the device, then retry.")
    }

    fun requireCamera(context: Context): JSONObject? =
        denied(context, Manifest.permission.CAMERA)

    fun requireMic(context: Context): JSONObject? =
        denied(context, Manifest.permission.RECORD_AUDIO)

    fun requireLocation(context: Context): JSONObject? {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (fine == PackageManager.PERMISSION_GRANTED || coarse == PackageManager.PERMISSION_GRANTED) {
            return null
        }
        return JSONObject()
            .put("ok", false)
            .put("error", "permission_denied")
            .put("missing", "ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION")
            .put("hint", "Grant location permission on the device, then retry.")
    }
}
