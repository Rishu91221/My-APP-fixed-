package com.platform.agent.oem

import android.app.PendingIntent
import android.app.admin.DevicePolicyManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.UserManager
import com.platform.agent.core.DeviceAuth
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class PackageInstallStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val operation = when (intent.action) {
            ACTION_UNINSTALL -> "uninstall"
            ACTION_INSTALL -> "install"
            else -> if (intent.hasExtra(EXTRA_PACKAGE)) "uninstall" else "install"
        }
        val statusCode = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)
        val sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        val pkg = intent.getStringExtra(PackageInstaller.EXTRA_PACKAGE_NAME)
            ?: intent.getStringExtra(EXTRA_PACKAGE)
            ?: ""

        val statusLabel = when (statusCode) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> "pending_user_action"
            PackageInstaller.STATUS_SUCCESS -> "success"
            PackageInstaller.STATUS_FAILURE -> "failure"
            PackageInstaller.STATUS_FAILURE_ABORTED -> "failure_aborted"
            PackageInstaller.STATUS_FAILURE_BLOCKED -> "failure_blocked"
            PackageInstaller.STATUS_FAILURE_CONFLICT -> "failure_conflict"
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE -> "failure_incompatible"
            PackageInstaller.STATUS_FAILURE_INVALID -> "failure_invalid"
            PackageInstaller.STATUS_FAILURE_STORAGE -> "failure_storage"
            else -> "status_$statusCode"
        }
        val value = if (message.isNullOrBlank()) statusLabel else "$statusLabel:$message"

        val prefs = context.getSharedPreferences("package_installer_results", Context.MODE_PRIVATE).edit()
        if (sessionId >= 0) {
            prefs.putString("${operation}_$sessionId", value)
        }
        if (pkg.isNotBlank()) {
            prefs.putString("${operation}_$pkg", value)
        }
        prefs.apply()
    }

    companion object {
        const val ACTION_INSTALL = "com.platform.agent.oem.ACTION_PACKAGE_INSTALL_STATUS"
        const val ACTION_UNINSTALL = "com.platform.agent.oem.ACTION_PACKAGE_UNINSTALL_STATUS"
        const val EXTRA_PACKAGE = "com.platform.agent.oem.EXTRA_PACKAGE"
    }
}

/**
 * Device Owner helpers.
 *
 * Becoming Device Owner is only possible via enterprise provisioning (QR / NFC /
 * zero-touch / afw#setup / adb on an unprovisioned device). A normal installed app
 * cannot silently promote itself. This helper:
 *  - reports DO / PO / DA state
 *  - builds standard QR provisioning payload for this DPC
 *  - tries managed-provisioning intents when the platform allows
 *  - exposes post-DO management APIs when already Device Owner
 */
object DeviceOwnerHelper {
    fun adminComponent(context: Context): ComponentName =
        ComponentName(context, PlatformDeviceAdminReceiver::class.java)

    fun dpm(context: Context): DevicePolicyManager =
        context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager

    fun isDeviceOwner(context: Context): Boolean = try {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP &&
            dpm(context).isDeviceOwnerApp(context.packageName)
    } catch (_: Exception) {
        false
    }

    fun isProfileOwner(context: Context): Boolean = try {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP &&
            dpm(context).isProfileOwnerApp(context.packageName)
    } catch (_: Exception) {
        false
    }

    fun isAdminActive(context: Context): Boolean = try {
        dpm(context).isAdminActive(adminComponent(context))
    } catch (_: Exception) {
        false
    }

    fun statusJson(context: Context): JSONObject {
        val doActive = isDeviceOwner(context)
        val po = isProfileOwner(context)
        val da = isAdminActive(context)
        return JSONObject()
            .put("ok", true)
            .put("device_owner", doActive)
            .put("profile_owner", po)
            .put("device_admin_active", da)
            .put("agent_enrolled", DeviceAuth.isProvisioned(context))
            .put("management_mode", when {
                doActive -> "device_owner"
                po -> "profile_owner"
                da -> "device_admin"
                else -> "none"
            })
            .put("mdm_management_ready", (doActive || po) && DeviceAuth.isProvisioned(context))
            .put("package", context.packageName)
            .put("admin_component", adminComponent(context).flattenToString())
            .put(
                "level",
                when {
                    doActive -> "device_owner"
                    po -> "profile_owner"
                    da -> "device_admin"
                    else -> "none"
                }
            )
            .put(
                "provisioning_ready_hint",
                if (doActive) {
                    "Already Device Owner — fully managed device APIs enabled."
                } else if (po) {
                    "Profile Owner active — work-profile-scoped management APIs enabled."
                } else {
                    "To become Device Owner: factory-reset then scan the Android Enterprise provisioning QR, or use adb on an unprovisioned device: dpm set-device-owner ${adminComponent(context).flattenToString()}"
                }
            )
            .put("qr_payload", JSONObject()
                .put("available", false)
                .put("hint", "Generate the Android Enterprise QR with an HTTPS APK URL and signing-certificate checksum."))
            .put("adb_command", "adb shell dpm set-device-owner ${adminComponent(context).flattenToString()}")
    }

    /**
     * Standard Android Enterprise QR code fields for this package as DPC.
     * The DPC APK must be hosted over HTTPS and its signing-certificate checksum supplied.
     */
    fun provisioningQrJson(
        context: Context,
        apkDownloadUrl: String? = null,
        wifiSsid: String? = null,
        wifiPassword: String? = null,
        wifiSecurity: String = "WPA",
        locale: String = "en_US",
        timezone: String = "UTC",
        apkSignatureChecksum: String? = null,
    ): JSONObject {
        val o = JSONObject()
        // Android uses these keys in the QR payload (stringified JSON).
        o.put("android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME", adminComponent(context).flattenToString())
        o.put("android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_NAME", context.packageName)
        o.put("android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED", true)
        o.put("android.app.extra.PROVISIONING_SKIP_ENCRYPTION", false)
        o.put("android.app.extra.PROVISIONING_LOCAL_TIME", System.currentTimeMillis())
        o.put("android.app.extra.PROVISIONING_LOCALE", locale)
        o.put("android.app.extra.PROVISIONING_TIME_ZONE", timezone)
        if (apkDownloadUrl.isNullOrBlank()) {
            return JSONObject()
                .put("ok", false)
                .put("error", "apk_download_url_required")
                .put("hint", "Android Enterprise QR provisioning requires an HTTPS APK download URL and its signing-certificate SHA-256 checksum.")
        }
        if (!apkDownloadUrl.trim().startsWith("https://", ignoreCase = true)) {
            return JSONObject().put("ok", false).put("error", "apk_download_url_must_use_https")
        }
        val checksum = apkSignatureChecksum?.trim().orEmpty()
        if (checksum.isBlank()) {
            return JSONObject()
                .put("ok", false)
                .put("error", "apk_signature_checksum_required")
                .put("hint", "Provide the URL-safe Base64 SHA-256 signing-certificate checksum for the APK.")
        }
        val decoded = try {
            android.util.Base64.decode(checksum, android.util.Base64.URL_SAFE or android.util.Base64.NO_WRAP or android.util.Base64.NO_PADDING)
        } catch (_: IllegalArgumentException) { byteArrayOf() }
        if (decoded.size != 32) {
            return JSONObject().put("ok", false).put("error", "invalid_apk_signature_checksum")
        }
        o.put("android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION", apkDownloadUrl.trim())
        o.put("android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM", checksum)
        if (!wifiSsid.isNullOrBlank()) {
            o.put("android.app.extra.PROVISIONING_WIFI_SSID", wifiSsid)
            o.put("android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE", wifiSecurity)
            if (!wifiPassword.isNullOrBlank()) {
                o.put("android.app.extra.PROVISIONING_WIFI_PASSWORD", wifiPassword)
            }
        }
        return o
    }

    /** Attempt to start platform provisioning UI (often blocked if accounts already exist). */
    fun tryStartManagedProvisioning(context: Context): JSONObject {
        if (isDeviceOwner(context)) {
            return JSONObject().put("ok", true).put("already_device_owner", true)
        }
        return try {
            val intent = Intent(DevicePolicyManager.ACTION_PROVISION_MANAGED_DEVICE).apply {
                putExtra(
                    DevicePolicyManager.EXTRA_PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME,
                    adminComponent(context)
                )
                putExtra(DevicePolicyManager.EXTRA_PROVISIONING_SKIP_ENCRYPTION, false)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(context.packageManager) == null) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "provisioning_intent_unavailable")
                    .put("hint", "Use QR provisioning after factory reset, or adb set-device-owner on unprovisioned device")
                    .put("qr_payload", provisioningQrJson(context))
            }
            context.startActivity(intent)
            JSONObject()
                .put("ok", true)
                .put("started", true)
                .put("hint", "Platform provisioning UI launched — may fail if device already has accounts")
        } catch (ex: Exception) {
            JSONObject()
                .put("ok", false)
                .put("error", ex.message ?: "provision_start_failed")
                .put("qr_payload", provisioningQrJson(context))
        }
    }

    private fun requireDo(context: Context): JSONObject? {
        if (!isDeviceOwner(context)) {
            return JSONObject()
                .put("ok", false)
                .put("error", "not_device_owner")
                .put("hint", "Provision Device Owner first (QR / adb on unprovisioned device)")
        }
        return null
    }

    fun setUserRestriction(context: Context, key: String, enable: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            val admin = adminComponent(context)
            if (enable) dpm(context).addUserRestriction(admin, key)
            else dpm(context).clearUserRestriction(admin, key)
            JSONObject().put("ok", true).put("restriction", key).put("enabled", enable)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "restriction_failed")
        }
    }

    fun listCommonRestrictions(): JSONArray = JSONArray(
        listOf(
            UserManager.DISALLOW_FACTORY_RESET,
            UserManager.DISALLOW_SAFE_BOOT,
            UserManager.DISALLOW_ADD_USER,
            UserManager.DISALLOW_USB_FILE_TRANSFER,
            UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES,
            UserManager.DISALLOW_CONFIG_WIFI,
            UserManager.DISALLOW_CONFIG_BLUETOOTH,
            UserManager.DISALLOW_OUTGOING_CALLS,
            UserManager.DISALLOW_SMS,
            UserManager.DISALLOW_MOUNT_PHYSICAL_MEDIA,
            UserManager.DISALLOW_DEBUGGING_FEATURES,
            UserManager.DISALLOW_CONFIG_CREDENTIALS,
            UserManager.DISALLOW_CONFIG_VPN,
            UserManager.DISALLOW_CONFIG_TETHERING,
            UserManager.DISALLOW_SHARE_LOCATION,
            UserManager.DISALLOW_FUN,
            UserManager.DISALLOW_MODIFY_ACCOUNTS,
            UserManager.DISALLOW_REMOVE_USER,
            UserManager.DISALLOW_ADJUST_VOLUME,
            UserManager.DISALLOW_CONFIG_CELL_BROADCASTS,
            UserManager.DISALLOW_CONFIG_MOBILE_NETWORKS,
            UserManager.DISALLOW_CREATE_WINDOWS,
            UserManager.DISALLOW_DATA_ROAMING,
            UserManager.DISALLOW_SET_WALLPAPER,
            UserManager.DISALLOW_UNIFIED_PASSWORD,
        )
    )

    fun silentInstallApk(context: Context, path: String): JSONObject {
        requireDo(context)?.let { return it }
        val file = File(path)
        if (!file.isFile) {
            return JSONObject().put("ok", false).put("error", "apk_not_found").put("path", path)
        }
        // Session-based installer; DO can install without user confirmation on supported APIs.
        return try {
            val installer = context.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL
            )
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
            }
            val sessionId = installer.createSession(params)
            val session = installer.openSession(sessionId)
            file.inputStream().use { input ->
                session.openWrite("base.apk", 0, file.length()).use { out ->
                    input.copyTo(out)
                    session.fsync(out)
                }
            }
            val pi = PendingIntent.getBroadcast(
                context,
                sessionId,
                Intent(context, PackageInstallStatusReceiver::class.java).setAction(PackageInstallStatusReceiver.ACTION_INSTALL),
                PendingIntent.FLAG_UPDATE_CURRENT or
                    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            )
            session.commit(pi.intentSender)
            session.close()
            JSONObject().put("ok", true).put("status", "pending").put("session_id", sessionId).put("path", path)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "install_failed")
        }
    }

    fun packageOperationStatus(context: Context, operation: String, sessionId: Int = -1, packageName: String = ""): JSONObject {
        val key = if (operation.equals("uninstall", true)) "uninstall" else "install"
        val prefs = context.getSharedPreferences("package_installer_results", Context.MODE_PRIVATE)
        val result = when {
            sessionId >= 0 -> prefs.getString("${key}_$sessionId", null)
            packageName.isNotBlank() -> prefs.getString("${key}_$packageName", null)
            else -> null
        }
        return JSONObject()
            .put("ok", true)
            .put("operation", key)
            .put("status", result ?: "pending_or_unknown")
            .put("session_id", sessionId)
            .put("package", packageName)
    }

    fun uninstallPackage(context: Context, packageName: String): JSONObject {
        requireDo(context)?.let { return it }
        if (packageName.isBlank() || packageName == context.packageName) {
            return JSONObject().put("ok", false).put("error", "invalid_package")
        }
        return try {
            val pi = PendingIntent.getBroadcast(
                context,
                packageName.hashCode(),
                Intent(context, PackageInstallStatusReceiver::class.java)
                    .setAction(PackageInstallStatusReceiver.ACTION_UNINSTALL)
                    .putExtra(PackageInstallStatusReceiver.EXTRA_PACKAGE, packageName),
                PendingIntent.FLAG_UPDATE_CURRENT or
                    (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
            )
            context.packageManager.packageInstaller.uninstall(packageName, pi.intentSender)
            JSONObject().put("ok", true).put("status", "pending").put("package", packageName)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "uninstall_failed")
        }
    }

    fun setApplicationHidden(context: Context, packageName: String, hidden: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            val r = dpm(context).setApplicationHidden(adminComponent(context), packageName, hidden)
            JSONObject().put("ok", r).put("package", packageName).put("hidden", hidden)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "hide_failed")
        }
    }

    fun setLockTaskPackages(context: Context, packages: List<String>): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setLockTaskPackages(adminComponent(context), packages.toTypedArray())
            JSONObject().put("ok", true).put("packages", JSONArray(packages))
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "kiosk_failed")
        }
    }

    fun grantRuntimePermission(context: Context, packageName: String, permission: String): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            dpm(context).setPermissionGrantState(
                adminComponent(context),
                packageName,
                permission,
                DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED
            )
            JSONObject().put("ok", true).put("package", packageName).put("permission", permission)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "grant_failed")
        }
    }

    fun reboot(context: Context): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                dpm(context).reboot(adminComponent(context))
                JSONObject().put("ok", true).put("action", "reboot")
            } else {
                JSONObject().put("ok", false).put("error", "api_too_low")
            }
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "reboot_failed")
        }
    }

    fun wipe(context: Context, reason: String = "do_wipe"): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                dpm(context).wipeData(0, reason)
            } else {
                @Suppress("DEPRECATION")
                dpm(context).wipeData(0)
            }
            JSONObject().put("ok", true).put("action", "wipe")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "wipe_failed")
        }
    }

    fun lockNow(context: Context): JSONObject {
        if (!isDeviceOwner(context) && !isAdminActive(context)) {
            return JSONObject().put("ok", false).put("error", "not_admin_or_owner")
        }
        return try {
            dpm(context).lockNow()
            JSONObject().put("ok", true).put("action", "lockNow")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "lock_failed")
        }
    }

    // ——— MDM-grade Device Owner controls (SOTI-class surface) ———

    fun setCameraDisabled(context: Context, disabled: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setCameraDisabled(adminComponent(context), disabled)
            JSONObject().put("ok", true).put("camera_disabled", disabled)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "camera_policy_failed")
        }
    }

    fun setScreenCaptureDisabled(context: Context, disabled: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setScreenCaptureDisabled(adminComponent(context), disabled)
            JSONObject().put("ok", true).put("screen_capture_disabled", disabled)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "screencap_policy_failed")
        }
    }

    fun setStatusBarDisabled(context: Context, disabled: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            dpm(context).setStatusBarDisabled(adminComponent(context), disabled)
            JSONObject().put("ok", true).put("status_bar_disabled", disabled)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "statusbar_failed")
        }
    }

    fun setKeyguardDisabled(context: Context, disabled: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            val ok = dpm(context).setKeyguardDisabled(adminComponent(context), disabled)
            JSONObject().put("ok", ok).put("keyguard_disabled", disabled)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "keyguard_failed")
        }
    }

    fun setPasswordQuality(context: Context, quality: String, minLength: Int = 6): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            val admin = adminComponent(context)
            val q = when (quality.lowercase()) {
                "numeric" -> DevicePolicyManager.PASSWORD_QUALITY_NUMERIC
                "numeric_complex" -> DevicePolicyManager.PASSWORD_QUALITY_NUMERIC_COMPLEX
                "alphabetic" -> DevicePolicyManager.PASSWORD_QUALITY_ALPHABETIC
                "alphanumeric" -> DevicePolicyManager.PASSWORD_QUALITY_ALPHANUMERIC
                "complex" -> DevicePolicyManager.PASSWORD_QUALITY_COMPLEX
                "biometric_weak" -> DevicePolicyManager.PASSWORD_QUALITY_BIOMETRIC_WEAK
                "unspecified", "none" -> DevicePolicyManager.PASSWORD_QUALITY_UNSPECIFIED
                else -> DevicePolicyManager.PASSWORD_QUALITY_SOMETHING
            }
            @Suppress("DEPRECATION")
            dpm(context).setPasswordQuality(admin, q)
            if (minLength > 0) {
                @Suppress("DEPRECATION")
                dpm(context).setPasswordMinimumLength(admin, minLength.coerceIn(4, 16))
            }
            JSONObject().put("ok", true).put("quality", quality).put("min_length", minLength)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "password_policy_failed")
        }
    }

    fun setMaximumFailedPasswordsForWipe(context: Context, count: Int): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            @Suppress("DEPRECATION")
            dpm(context).setMaximumFailedPasswordsForWipe(adminComponent(context), count.coerceIn(0, 20))
            JSONObject().put("ok", true).put("max_failed", count.coerceIn(0, 20))
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "failed_pwd_policy")
        }
    }

    fun setMaximumTimeToLock(context: Context, ms: Long): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setMaximumTimeToLock(adminComponent(context), ms.coerceAtLeast(0L))
            JSONObject().put("ok", true).put("max_time_to_lock_ms", ms)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "time_to_lock_failed")
        }
    }

    fun suspendPackages(context: Context, packages: List<String>, suspended: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            val result = dpm(context).setPackagesSuspended(adminComponent(context), packages.toTypedArray(), suspended)
            JSONObject()
                .put("ok", true)
                .put("suspended", suspended)
                .put("requested", packages.size)
                .put("failed", result?.toList() ?: emptyList<String>())
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "suspend_failed")
        }
    }

    fun clearApplicationUserData(context: Context, packageName: String): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            val latch = CountDownLatch(1)
            val ok = AtomicBoolean(false)
            dpm(context).clearApplicationUserData(
                adminComponent(context),
                packageName,
                context.mainExecutor,
            ) { _, succeeded ->
                ok.set(succeeded)
                latch.countDown()
            }
            latch.await(15, TimeUnit.SECONDS)
            JSONObject().put("ok", ok.get()).put("package", packageName)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "clear_data_failed")
        }
    }

    fun setMasterVolumeMuted(context: Context, muted: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            dpm(context).setMasterVolumeMuted(adminComponent(context), muted)
            JSONObject().put("ok", true).put("muted", muted)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "mute_failed")
        }
    }

    fun setAutoTimeRequired(context: Context, required: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            @Suppress("DEPRECATION")
            dpm(context).setAutoTimeRequired(adminComponent(context), required)
            JSONObject().put("ok", true).put("auto_time_required", required)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "auto_time_failed")
        }
    }

    fun setGlobalSetting(context: Context, setting: String, value: String): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setGlobalSetting(adminComponent(context), setting, value)
            JSONObject().put("ok", true).put("setting", setting).put("value", value)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "global_setting_failed")
        }
    }

    fun setSecureSetting(context: Context, setting: String, value: String): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setSecureSetting(adminComponent(context), setting, value)
            JSONObject().put("ok", true).put("setting", setting).put("value", value)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "secure_setting_failed")
        }
    }

    fun setLockTaskFeatures(context: Context, flags: Int): JSONObject {
        requireDo(context)?.let { return it }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            return JSONObject().put("ok", false).put("error", "api_too_low")
        }
        return try {
            dpm(context).setLockTaskFeatures(adminComponent(context), flags)
            JSONObject().put("ok", true).put("flags", flags)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "lock_task_features_failed")
        }
    }

    fun setUninstallBlocked(context: Context, packageName: String, blocked: Boolean): JSONObject {
        requireDo(context)?.let { return it }
        return try {
            dpm(context).setUninstallBlocked(adminComponent(context), packageName, blocked)
            JSONObject().put("ok", true).put("package", packageName).put("uninstall_blocked", blocked)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "uninstall_block_failed")
        }
    }

    fun complianceReport(context: Context): JSONObject {
        val dpm = dpm(context)
        val admin = adminComponent(context)
        val doActive = isDeviceOwner(context)
        val base = statusJson(context)
        return try {
            val cameraDisabled = try { dpm.getCameraDisabled(admin) } catch (_: Exception) { false }
            val screenCapDisabled = try { dpm.getScreenCaptureDisabled(admin) } catch (_: Exception) { false }
            val storageEnc = try {
                @Suppress("DEPRECATION")
                dpm.storageEncryptionStatus
            } catch (_: Exception) { -1 }
            val pwdQuality = try {
                @Suppress("DEPRECATION")
                dpm.getPasswordQuality(admin)
            } catch (_: Exception) { -1 }
            val maxFail = try {
                @Suppress("DEPRECATION")
                dpm.getMaximumFailedPasswordsForWipe(admin)
            } catch (_: Exception) { -1 }
            val maxLock = try { dpm.getMaximumTimeToLock(admin) } catch (_: Exception) { -1L }
            base
                .put("ok", true)
                .put("compliance", JSONObject()
                    .put("device_owner", doActive)
                    .put("camera_disabled", cameraDisabled)
                    .put("screen_capture_disabled", screenCapDisabled)
                    .put("storage_encryption_status", storageEnc)
                    .put("password_quality", pwdQuality)
                    .put("max_failed_passwords", maxFail)
                    .put("max_time_to_lock_ms", maxLock)
                    .put("available_restrictions", listCommonRestrictions())
                )
        } catch (ex: Exception) {
            base.put("ok", false).put("error", ex.message ?: "compliance_failed")
        }
    }

    fun applyHardeningProfile(context: Context, profile: String = "enterprise"): JSONObject {
        requireDo(context)?.let { return it }
        val applied = JSONArray()
        val errors = JSONArray()
        fun step(name: String, block: () -> JSONObject) {
            val r = try { block() } catch (ex: Exception) {
                JSONObject().put("ok", false).put("error", ex.message ?: "failed")
            }
            if (r.optBoolean("ok", false)) applied.put(name) else errors.put(JSONObject().put("step", name).put("error", r.optString("error")))
        }
        // Baseline enterprise lockdown (non-destructive: no wipe)
        step("disallow_factory_reset") { setUserRestriction(context, UserManager.DISALLOW_FACTORY_RESET, true) }
        step("disallow_safe_boot") { setUserRestriction(context, UserManager.DISALLOW_SAFE_BOOT, true) }
        step("disallow_debug") { setUserRestriction(context, UserManager.DISALLOW_DEBUGGING_FEATURES, true) }
        step("disallow_unknown_sources") { setUserRestriction(context, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, true) }
        step("disallow_add_user") { setUserRestriction(context, UserManager.DISALLOW_ADD_USER, true) }
        step("disallow_usb_file_transfer") { setUserRestriction(context, UserManager.DISALLOW_USB_FILE_TRANSFER, true) }
        if (profile == "kiosk" || profile == "strict") {
            step("screen_capture_off") { setScreenCaptureDisabled(context, true) }
            step("status_bar_off") { setStatusBarDisabled(context, true) }
        }
        if (profile == "strict") {
            step("camera_off") { setCameraDisabled(context, true) }
            step("password_alphanumeric") { setPasswordQuality(context, "alphanumeric", 8) }
            step("max_failed_wipe_10") { setMaximumFailedPasswordsForWipe(context, 10) }
        }
        return JSONObject()
            .put("ok", errors.length() == 0)
            .put("profile", profile)
            .put("applied", applied)
            .put("errors", errors)
    }
}
