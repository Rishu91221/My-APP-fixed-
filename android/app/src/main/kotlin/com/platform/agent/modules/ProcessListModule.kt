package com.platform.agent.modules

import android.app.ActivityManager
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

object ProcessListModule : ImplantModule {
    override val commandName = "proc_list"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val limit = params.optInt("limit", 150).coerceIn(1, 1000)
        val procs = JSONArray()

        val actMgr = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        @Suppress("DEPRECATION")
        actMgr?.runningAppProcesses?.take(limit)?.forEach { info ->
            procs.put(
                JSONObject()
                    .put("pid", info.pid)
                    .put("uid", info.uid)
                    .put("process_name", info.processName ?: "")
                    .put("importance", info.importance)
                    .put("pkg_list", JSONArray(info.pkgList?.toList() ?: emptyList<String>()))
            )
        }

        if (procs.length() == 0) {
            val procDir = File("/proc")
            if (procDir.exists() && procDir.isDirectory) {
                val pidDirs = procDir.listFiles { f -> f.isDirectory && f.name.all { it.isDigit() } }
                    .orEmpty()
                    .take(limit)
                for (dir in pidDirs) {
                    val cmdline = try {
                        File(dir, "cmdline").readBytes()
                            .takeWhile { it != 0.toByte() }
                            .toByteArray()
                            .toString(Charsets.UTF_8)
                    } catch (_: Exception) {
                        ""
                    }
                    val comm = try {
                        File(dir, "comm").readText().trim()
                    } catch (_: Exception) {
                        ""
                    }
                    if (cmdline.isNotEmpty() || comm.isNotEmpty()) {
                        procs.put(
                            JSONObject()
                                .put("pid", dir.name.toIntOrNull() ?: -1)
                                .put("process_name", if (cmdline.isNotEmpty()) cmdline else comm)
                                .put("source", "procfs")
                        )
                    }
                }
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("count", procs.length())
            .put("processes", procs)
    }
}
