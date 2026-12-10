package com.platform.agent.modules

import android.content.Context
import com.platform.agent.core.Clock
import com.platform.agent.core.DeviceAuth
import org.json.JSONObject

object PingModule : ImplantModule {
    override val commandName = "ping"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val nonce = params.optString("nonce", "")
        return JSONObject()
            .put("ok", true)
            .put("device_id", DeviceAuth.deviceId(context))
            .put("uptime_ms", Clock.monotonicMillis())
            .put("timestamp_ms", Clock.wallMillis())
            .put("nonce", nonce)
            .put("module_count", ModuleRegistry.supportedCommands().size)
    }
}
