package com.platform.agent.modules

import android.content.Context
import com.platform.agent.root.RootBridge
import org.json.JSONObject

/**
 * KernelSU privileged exec. Same allowlist as root_shell — no arbitrary input.
 */
object KernelSuExecModule : ImplantModule {
    override val commandName = "ksu_exec"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val cmd = params.optString("cmd", "").trim()
            if (cmd.isEmpty()) {
                return JSONObject().put("ok", false).put("error", "missing_cmd")
            }
            if (!RootBridge.isCommandAllowed(cmd)) {
                return JSONObject()
                    .put("ok", false)
                    .put("error", "command_not_allowlisted")
                    .put("hint", "Only documented diagnostic / read-only root commands are permitted")
            }
            val timeoutSec = params.optLong("timeout_sec", 30L).coerceIn(1L, 120L)
            RootBridge.execRoot(cmd, timeoutSec)
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "ksu_exec_failed")
        }
    }
}
