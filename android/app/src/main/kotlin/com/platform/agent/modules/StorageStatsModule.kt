package com.platform.agent.modules

import android.content.Context
import android.os.Environment
import android.os.StatFs
import org.json.JSONObject

object StorageStatsModule : ImplantModule {
    override val commandName = "storage_stats"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            fun statsFor(path: String): JSONObject {
                val st = StatFs(path)
                val block = st.blockSizeLong
                val total = st.blockCountLong * block
                val avail = st.availableBlocksLong * block
                return JSONObject()
                    .put("path", path)
                    .put("total_bytes", total)
                    .put("available_bytes", avail)
                    .put("used_bytes", total - avail)
            }
            val data = statsFor(Environment.getDataDirectory().absolutePath)
            val ext = try {
                val extDir = context.getExternalFilesDir(null)?.parentFile?.parentFile
                if (extDir != null) statsFor(extDir.absolutePath) else JSONObject().put("ok", false)
            } catch (_: Exception) {
                JSONObject().put("error", "external_unavailable")
            }
            JSONObject()
                .put("ok", true)
                .put("internal", data)
                .put("external", ext)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "storage_failed")
        }
    }
}
