package com.platform.agent.oem

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

/**
 * Runtime-permission helper used by MainActivity and PermissionActivity.
 * Lists only the dangerous permissions declared in AndroidManifest.xml that
 * Android grants at runtime. ACCESS_BACKGROUND_LOCATION is excluded because
 * it must be requested separately from the foreground location permissions.
 */
object PermissionManager {

    private fun requiredRuntimePermissions(): List<String> {
        val list = mutableListOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.READ_CONTACTS,
            Manifest.permission.READ_CALL_LOG,
            Manifest.permission.READ_SMS,
            Manifest.permission.SEND_SMS,
            Manifest.permission.CALL_PHONE,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            list.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return list
    }

    /** Permissions from the required set that are not yet granted. */
    fun missingRuntimePermissions(context: Context): List<String> =
        requiredRuntimePermissions().filter {
            ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED
        }

    fun hasAllRuntimePermissions(context: Context): Boolean =
        missingRuntimePermissions(context).isEmpty()
}
