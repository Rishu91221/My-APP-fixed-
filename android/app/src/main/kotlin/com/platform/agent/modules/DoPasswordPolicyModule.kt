package com.platform.agent.modules

import android.content.Context
import com.platform.agent.oem.DeviceOwnerHelper
import org.json.JSONObject

object DoPasswordPolicyModule : ImplantModule {
    override val commandName = "do_password_policy"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val quality = params.optString("quality", "alphanumeric")
            val minLength = params.optInt("min_length", 8)
            val maxFailed = params.optInt("max_failed_wipe", -1)
            val maxLockMs = params.optLong("max_time_to_lock_ms", -1L)
            val out = DeviceOwnerHelper.setPasswordQuality(context, quality, minLength)
            if (!out.optBoolean("ok", false))
            val result = out
        if (maxFailed >= 0) {
            val r = DeviceOwnerHelper.setMaximumFailedPasswordsForWipe(context, maxFailed)
            out.put("max_failed", r)
        }
        if (maxLockMs >= 0) {
            val r = DeviceOwnerHelper.setMaximumTimeToLock(context, maxLockMs)
            out.put("max_lock", r)
        }
        return out
    }
            if (result is JSONObject && !result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "do_password_policy_failed")
        }
    }
