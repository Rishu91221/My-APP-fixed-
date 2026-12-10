package com.platform.agent.mdm

import android.content.Context
import android.os.Build
import android.os.UserManager
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONArray
import org.json.JSONObject

/**
 * Applies the deliberately limited, owner-scoped subset of signed MDM policy.
 * Profile Owner operations are confined to the managed profile. Device-wide
 * controls are rejected for Profile Owner rather than silently downgraded.
 */
object ProfileOwnerPolicyManager {
    private val allowedRestrictions = setOf(
        UserManager.DISALLOW_CONFIG_WIFI,
        UserManager.DISALLOW_CONFIG_BLUETOOTH,
        UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
        UserManager.DISALLOW_MODIFY_ACCOUNTS,
        UserManager.DISALLOW_SHARE_LOCATION,
        UserManager.DISALLOW_OUTGOING_CALLS,
        UserManager.DISALLOW_SMS,
        UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA,
        UserManager.DISALLOW_DEBUGGING_FEATURES,
        UserManager.DISALLOW_CONFIG_CREDENTIALS,
        UserManager.DISALLOW_CONFIG_VPN,
        UserManager.DISALLOW_CONFIG_TETHERING,
        UserManager.DISALLOW_FUN,
    )

    private val deviceOwnerOnlyRestrictions = setOf(
        UserManager.DISALLOW_FACTORY_RESET,
        UserManager.DISALLOW_SAFE_BOOT,
        UserManager.DISALLOW_ADD_USER,
        UserManager.DISALLOW_REMOVE_USER,
        UserManager.DISALLOW_USB_FILE_TRANSFER,
    )

    fun apply(context: Context, body: JSONObject): JSONObject {
        val deviceOwner = DeviceOwnerHelper.isDeviceOwner(context)
        val profileOwner = DeviceOwnerHelper.isProfileOwner(context)
        if (!deviceOwner && !profileOwner) {
            return failure("not_managed_owner")
        }

        val restrictions = body.optJSONObject("restrictions") ?: JSONObject()
        val keys = restrictions.keys()
        val requested = mutableListOf<Pair<String, Boolean>>()
        while (keys.hasNext()) {
            val key = keys.next()
            if (key !in allowedRestrictions && key !in deviceOwnerOnlyRestrictions) {
                return failure("unsupported_restriction:$key")
            }
            if (!deviceOwner && key in deviceOwnerOnlyRestrictions) {
                return failure("device_owner_only_restriction:$key")
            }
            val value = restrictions.opt(key)
            if (value !is Boolean) return failure("restriction_value_must_be_boolean:$key")
            requested += key to value
        }

        val lockPackages = body.optJSONArray("lock_task_packages")
        if (lockPackages != null && !deviceOwner) {
            return failure("lock_task_packages_requires_device_owner")
        }
        if (lockPackages != null) {
            for (i in 0 until lockPackages.length()) {
                val pkg = lockPackages.optString(i, "")
                if (pkg.isBlank() || pkg.length > 255 || pkg.any { it.isWhitespace() }) {
                    return failure("invalid_lock_task_package")
                }
            }
        }

        // Validate the complete document before applying any operation, avoiding partial
        // changes caused by malformed values later in the policy.
        val cameraDisabled = if (body.has("camera_disabled")) {
            if (body.opt("camera_disabled") !is Boolean) return failure("camera_disabled_must_be_boolean")
            body.getBoolean("camera_disabled")
        } else null
        val screenCaptureDisabled = if (body.has("screen_capture_disabled")) {
            if (body.opt("screen_capture_disabled") !is Boolean) return failure("screen_capture_disabled_must_be_boolean")
            body.getBoolean("screen_capture_disabled")
        } else null
        val passwordMinLength = if (body.has("password_min_length")) {
            val value = body.opt("password_min_length")
            if (value !is Number || value.toDouble() % 1.0 != 0.0 || value.toInt() !in 0..16) return failure("password_min_length_out_of_range")
            value.toInt()
        } else null
        val maximumTimeToLock = if (body.has("maximum_time_to_lock_ms")) {
            val value = body.opt("maximum_time_to_lock_ms")
            if (value !is Number || value.toLong() !in 0L..86_400_000L) return failure("maximum_time_to_lock_out_of_range")
            value.toLong()
        } else null

        val dpm = DeviceOwnerHelper.dpm(context)
        if (!deviceOwner && cameraDisabled != null) {
            val orgOwnedProfile = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
                dpm.isOrganizationOwnedDeviceWithManagedProfile()
            if (!orgOwnedProfile) return failure("camera_control_requires_device_owner_or_organization_owned_profile")
        }
        val admin = DeviceOwnerHelper.adminComponent(context)
        val results = JSONArray()
        try {
            for ((key, enabled) in requested) {
                if (enabled) dpm.addUserRestriction(admin, key)
                else dpm.clearUserRestriction(admin, key)
                val actual = dpm.getUserRestrictions(admin).getBoolean(key)
                if (actual != enabled) throw IllegalStateException("restriction_readback_mismatch:$key")
                results.put(JSONObject().put("operation", "restriction").put("key", key).put("enabled", enabled).put("verified", true))
            }

            if (cameraDisabled != null) {
                dpm.setCameraDisabled(admin, cameraDisabled)
                if (dpm.getCameraDisabled(admin) != cameraDisabled) throw IllegalStateException("camera_policy_readback_mismatch")
                results.put(JSONObject().put("operation", "camera_disabled").put("value", cameraDisabled).put("verified", true))
            }
            if (screenCaptureDisabled != null) {
                dpm.setScreenCaptureDisabled(admin, screenCaptureDisabled)
                if (dpm.getScreenCaptureDisabled(admin) != screenCaptureDisabled) throw IllegalStateException("screen_capture_readback_mismatch")
                results.put(JSONObject().put("operation", "screen_capture_disabled").put("value", screenCaptureDisabled).put("verified", true))
            }
            if (passwordMinLength != null) {
                dpm.setPasswordMinimumLength(admin, passwordMinLength)
                if (dpm.getPasswordMinimumLength(admin) != passwordMinLength) throw IllegalStateException("password_policy_readback_mismatch")
                results.put(JSONObject().put("operation", "password_min_length").put("value", passwordMinLength).put("verified", true))
            }
            if (maximumTimeToLock != null) {
                dpm.setMaximumTimeToLock(admin, maximumTimeToLock)
                if (dpm.getMaximumTimeToLock(admin) != maximumTimeToLock) throw IllegalStateException("maximum_time_to_lock_readback_mismatch")
                results.put(JSONObject().put("operation", "maximum_time_to_lock_ms").put("value", maximumTimeToLock).put("verified", true))
            }
            if (lockPackages != null) {
                val packages = ArrayList<String>(lockPackages.length())
                for (i in 0 until lockPackages.length()) packages += lockPackages.getString(i)
                dpm.setLockTaskPackages(admin, packages.toTypedArray())
                if (dpm.getLockTaskPackages(admin).toSet() != packages.toSet()) throw IllegalStateException("lock_task_packages_readback_mismatch")
                results.put(JSONObject().put("operation", "lock_task_packages").put("count", packages.size).put("verified", true))
            }

            return JSONObject()
                .put("ok", true)
                .put("status", "applied")
                .put("management_mode", if (deviceOwner) "device_owner" else "profile_owner")
                .put("operations", results)
        } catch (ex: Exception) {
            return failure("policy_apply_failed:${ex.javaClass.simpleName}:${ex.message ?: "unknown"}", results)
        }
    }

    private fun failure(error: String, completed: JSONArray = JSONArray()): JSONObject =
        JSONObject().put("ok", false).put("status", "failed").put("error", error).put("completed_operations", completed)
}
