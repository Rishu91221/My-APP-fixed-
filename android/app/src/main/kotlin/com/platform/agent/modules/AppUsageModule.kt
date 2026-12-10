package com.platform.agent.modules

import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object AppUsageModule : ImplantModule {
    override val commandName = "app_usage"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        if (Build.VERSION.SDK_INT < 22) {
            return JSONObject().put("ok", false).put("error", "requires_api_22")
        }
        return try {
            val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val end = System.currentTimeMillis()
            val days = params.optLong("days", 1L).coerceIn(1L, 30L)
            val start = end - days * 24L * 3600L * 1000L
            val stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end)
                ?: emptyList()
            val limit = params.optInt("limit", 40).coerceIn(1, 200)
            val sorted = stats.sortedByDescending { it.totalTimeInForeground }.take(limit)
            val arr = JSONArray()
            for (s in sorted) {
                if (s.totalTimeInForeground <= 0) continue
                arr.put(
                    JSONObject()
                        .put("package", s.packageName)
                        .put("total_time_ms", s.totalTimeInForeground)
                        .put("last_used", s.lastTimeUsed)
                        .put("first_stamp", s.firstTimeStamp)
                        .put("last_stamp", s.lastTimeStamp)
                )
            }
            JSONObject()
                .put("ok", true)
                .put("count", arr.length())
                .put("days", days)
                .put("apps", arr)
                .put("hint", if (arr.length() == 0) "Grant Usage Access in system settings" else JSONObject.NULL)
        } catch (ex: SecurityException) {
            JSONObject().put("ok", false).put("error", "permission_denied").put("hint", "PACKAGE_USAGE_STATS")
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "app_usage_failed")
        }
    }
}
