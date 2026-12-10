package com.platform.agent.modules

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

object FileListModule : ImplantModule {
    override val commandName = "file_list"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val rawPath = params.optString("path", context.filesDir.absolutePath).trim()
        val dir = File(rawPath)
        if (!dir.exists()) {
            return JSONObject().put("ok", false).put("error", "path_not_found").put("path", rawPath)
        }
        if (!dir.isDirectory) {
            return JSONObject().put("ok", false).put("error", "not_a_directory").put("path", rawPath)
        }

        val children = dir.listFiles().orEmpty().sortedBy { it.name.lowercase() }
        val entries = JSONArray()
        for (child in children) {
            entries.put(
                JSONObject()
                    .put("name", child.name)
                    .put("path", child.absolutePath)
                    .put("is_dir", child.isDirectory)
                    .put("size_bytes", if (child.isFile) child.length() else 0L)
                    .put("last_modified", child.lastModified())
                    .put("readable", child.canRead())
                    .put("writable", child.canWrite())
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("path", dir.absolutePath)
            .put("count", entries.length())
            .put("entries", entries)
    }
}
