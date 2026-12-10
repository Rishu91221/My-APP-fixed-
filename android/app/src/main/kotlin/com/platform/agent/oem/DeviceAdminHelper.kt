package com.platform.agent.oem

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import com.platform.agent.core.Logx
import org.json.JSONObject

/**
 * In-app Device Admin activation (standard Android user consent dialog).
 * Does NOT require factory reset or `dpm set-device-owner` provisioning.
 * Privileges are Device Admin only — weaker than Device Owner / root.
 */
object DeviceAdminHelper {
    fun adminComponent(context: Context): ComponentName =
        ComponentName(context, PlatformDeviceAdminReceiver::class.java)

    fun dpm(context: Context): DevicePolicyManager =
        context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

    fun isAdminActive(context: Context): Boolean {
        return try {
            dpm(context).isAdminActive(adminComponent(context))
        } catch (_: Exception) {
            false
        }
    }

    /** True only if this package is Device Owner (rare; needs prior provisioning). */
    fun isDeviceOwner(context: Context): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                dpm(context).isDeviceOwnerApp(context.packageName)
            } else false
        } catch (_: Exception) {
            false
        }
    }

    fun isProfileOwner(context: Context): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                dpm(context).isProfileOwnerApp(context.packageName)
            } else false
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Launch the system "Activate device admin" screen.
     * User must tap Activate — Android does not allow silent admin grant from a normal app.
     */
    fun requestActivation(context: Context, explanation: String? = null): Boolean {
        return try {
            if (isAdminActive(context)) return true
            val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
                putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent(context))
                putExtra(
                    DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                    explanation
                        ?: "Allow device administrator so the agent can lock the device, apply password policy, and wipe if required."
                )
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            Logx.i("DeviceAdmin", "Activation UI launched")
            true
        } catch (ex: Exception) {
            Logx.e("DeviceAdmin", "Failed to launch activation UI", ex)
            false
        }
    }

    fun statusJson(context: Context): JSONObject {
        val active = isAdminActive(context)
        val owner = isDeviceOwner(context)
        val profile = isProfileOwner(context)
        return JSONObject()
            .put("ok", true)
            .put("device_admin_active", active)
            .put("device_owner", owner)
            .put("profile_owner", profile)
            .put("package", context.packageName)
            .put("component", adminComponent(context).flattenToString())
            .put(
                "level",
                when {
                    owner -> "device_owner"
                    profile -> "profile_owner"
                    active -> "device_admin"
                    else -> "none"
                }
            )
            .put(
                "hint",
                when {
                    owner -> "Device Owner active — strongest management APIs available to this app."
                    active -> "Device Admin active — lock/wipe/password policies available. Not full Device Owner."
                    else -> "Device Admin not active. Run device_admin_enable so the user can approve the system dialog."
                }
            )
            .put(
                "capabilities_when_admin",
                org.json.JSONArray(
                    listOf(
                        "force lock",
                        "wipe data (factory reset)",
                        "password policies",
                        "disable camera (policy)",
                        "watch login attempts"
                    )
                )
            )
    }

    fun forceLock(context: Context): JSONObject {
        if (!isAdminActive(context)) {
            return JSONObject().put("ok", false).put("error", "device_admin_not_active")
        }
        return try {
            dpm(context).lockNow()
            JSONObject().put("ok", true).put("action", "lockNow")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "lock_failed")
        }
    }

    /** Destructive: factory reset via Device Admin. */
    fun wipeData(context: Context, reason: String = "operator_wipe"): JSONObject {
        if (!isAdminActive(context)) {
            return JSONObject().put("ok", false).put("error", "device_admin_not_active")
        }
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                dpm(context).wipeData(0, reason)
            } else {
                @Suppress("DEPRECATION")
                dpm(context).wipeData(0)
            }
            JSONObject().put("ok", true).put("action", "wipeData")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "wipe_failed")
        }
    }

    fun setCameraDisabled(context: Context, disabled: Boolean): JSONObject {
        if (!isAdminActive(context)) {
            return JSONObject().put("ok", false).put("error", "device_admin_not_active")
        }
        return try {
            dpm(context).setCameraDisabled(adminComponent(context), disabled)
            JSONObject().put("ok", true).put("camera_disabled", disabled)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "camera_policy_failed")
        }
    }
}
