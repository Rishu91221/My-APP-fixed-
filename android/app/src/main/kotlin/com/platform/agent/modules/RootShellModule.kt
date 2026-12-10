package com.platform.agent.modules

import android.content.Context
import com.platform.agent.root.RootBridge
import org.json.JSONObject

/**
 * Privileged shell. Commands must match [RootBridge] allowlist patterns.
 * Arbitrary shell input is rejected.
 */
object RootShellModule : ImplantModule {
    override val commandName = "root_shell"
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
            val rootBridgeRes = RootBridge.execRoot(cmd, timeoutSec)
            if (rootBridgeRes.optBoolean("ok", false) || rootBridgeRes.has("exit_code")) {
                return rootBridgeRes
            }
            // Controlled fallback only for allowlisted commands
            ShellModule.runCommand(listOf("su", "-c", cmd), timeoutSec.coerceIn(1L, 60L))
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "root_shell_failed")
        }
    }
}
