package com.platform.agent.modules

import android.content.Context
import com.platform.agent.core.Logx
import com.platform.agent.core.SecureStore
import org.json.JSONObject
import java.io.File

object WipeModule : ImplantModule {
    override val commandName = "wipe"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        var clearedItems = 0

        try {
            val targets = listOf(
                context.cacheDir,
                context.filesDir,
                context.noBackupFilesDir,
                File(context.applicationInfo.dataDir, "databases"),
                File(context.applicationInfo.dataDir, "shared_prefs")
            )
            targets.forEach { dir ->
                dir.listFiles()?.forEach { child ->
                    if (child.deleteRecursively()) clearedItems += 1
                }
            }
            SecureStore.deleteAlias()
        } catch (ex: Exception) {
            Logx.w("WipeModule", "Error during wipe cleanup", ex)
            return JSONObject()
                .put("ok", false)
                .put("cleared_items", clearedItems)
                .put("error", ex.message ?: "wipe_error")
        }

        return JSONObject()
            .put("ok", true)
            .put("cleared_items", clearedItems)
            .put("include_files", true)
    }
}
