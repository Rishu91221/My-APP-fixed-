package com.platform.agent.modules

import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import org.json.JSONObject

object KeyguardStatusModule : ImplantModule {
    override val commandName = "keyguard_status"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val kg = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
            val locked = kg.isKeyguardLocked
            val secure = kg.isKeyguardSecure
            val deviceSecure = if (Build.VERSION.SDK_INT >= 23) kg.isDeviceSecure else secure
            val deviceLocked = if (Build.VERSION.SDK_INT >= 22) kg.isDeviceLocked else locked
            JSONObject()
                .put("ok", true)
                .put("keyguard_locked", locked)
                .put("keyguard_secure", secure)
                .put("device_secure", deviceSecure)
                .put("device_locked", deviceLocked)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "keyguard_failed")
        }
    }
}
