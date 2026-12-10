package com.platform.agent.modules

import android.content.Context
import org.json.JSONObject
import java.io.File

object DiscardCaptureModule : ImplantModule {
    override val commandName: String = "discard_capture"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val outputPath = params.optString("output_path", "").trim()
        if (outputPath.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("error", "missing_output_path")
        }

        val file = File(outputPath)
        if (!file.exists()) {
            return JSONObject()
                .put("ok", true)
                .put("deleted", false)
                .put("reason", "already_missing")
                .put("path", file.absolutePath)
        }

        if (file.isDirectory) {
            return JSONObject()
                .put("ok", false)
                .put("error", "path_is_directory")
                .put("path", file.absolutePath)
        }

        val deleted = try {
            file.delete()
        } catch (ex: SecurityException) {
            return JSONObject()
                .put("ok", false)
                .put("error", ex.message ?: "delete_failed")
                .put("path", file.absolutePath)
        }

        return JSONObject()
            .put("ok", deleted)
            .put("deleted", deleted)
            .put("path", file.absolutePath)
    }
}
