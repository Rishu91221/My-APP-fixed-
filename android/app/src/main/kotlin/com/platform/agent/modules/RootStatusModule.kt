package com.platform.agent.modules
import android.content.Context
import com.platform.agent.root.RootBridge
import org.json.JSONObject
object RootStatusModule : ImplantModule {
    override val commandName = "root_status"
    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val result = RootBridge.fullReadiness()
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "root_status_failed")
        }
    }
}
