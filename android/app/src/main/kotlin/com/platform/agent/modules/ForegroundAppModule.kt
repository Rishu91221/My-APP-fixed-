package com.platform.agent.modules

import android.app.ActivityManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import org.json.JSONObject

object ForegroundAppModule : ImplantModule {
    override val commandName = "foreground_app"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            // Prefer usage stats (more reliable on modern Android)
            if (Build.VERSION.SDK_INT >= 22) {
                val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
                val end = System.currentTimeMillis()
                val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, end - 60_000L, end)
                val top = stats?.maxByOrNull { it.lastTimeUsed }
                if (top != null && top.lastTimeUsed > end - 120_000L) {
                    return JSONObject()
                        .put("ok", true)
                        .put("package", top.packageName)
                        .put("last_used", top.lastTimeUsed)
                        .put("source", "usage_stats")
                }
            }
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            @Suppress("DEPRECATION")
            val tasks = am.getRunningTasks(1)
            val topActivity = tasks.firstOrNull()?.topActivity
            JSONObject()
                .put("ok", topActivity != null)
                .put("package", topActivity?.packageName ?: "")
                .put("class", topActivity?.className ?: "")
                .put("source", "running_tasks")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "foreground_app_failed")
        }
    }
}
