package com.platform.agent.oem

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent
import com.platform.agent.core.Logx

/**
 * Device Admin / Device Owner receiver.
 * - Device Admin: user activates via system dialog (DeviceAdminHelper.requestActivation)
 * - Device Owner: set via QR / NFC / zero-touch / adb on unprovisioned device
 *   (`adb shell dpm set-device-owner com.platform.agent/.oem.PlatformDeviceAdminReceiver`)
 */
class PlatformDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        Logx.i("DeviceAdmin", "enabled")
    }

    override fun onDisabled(context: Context, intent: Intent) {
        Logx.w("DeviceAdmin", "disabled")
    }

    override fun onProfileProvisioningComplete(context: Context, intent: Intent) {
        Logx.i("DeviceAdmin", "profile/device provisioning complete")
        try {
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            launch?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (launch != null) context.startActivity(launch)
        } catch (ex: Exception) {
            Logx.e("DeviceAdmin", "post-provision launch failed", ex)
        }
    }

    override fun onPasswordChanged(context: Context, intent: Intent) {
        Logx.d("DeviceAdmin", "password changed")
    }

    override fun onPasswordFailed(context: Context, intent: Intent) {
        Logx.d("DeviceAdmin", "password failed")
    }

    override fun onPasswordSucceeded(context: Context, intent: Intent) {
        Logx.d("DeviceAdmin", "password succeeded")
    }
}