package com.platform.agent.modules
import android.content.Context
import com.platform.agent.ksu.KernelSuBridge
import org.json.JSONObject
object KernelSuModulesModule : ImplantModule {
    override val commandName = "ksu_modules"
    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val result = JSONObject().put("ok",true).put("ksu_available",KernelSuBridge.probe().available).put("modules",KernelSuBridge.listModules()).put("job",KernelSuBridge.currentJobProgress())
            if (!result.has("ok")) result.put("ok", true)
            result
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "ksu_modules_failed")
        }
    }
}
