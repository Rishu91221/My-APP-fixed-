package com.platform.agent.modules

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.StatFs
import com.platform.agent.core.Clock
import com.platform.agent.core.DeviceAuth
import com.platform.agent.net.FallbackLadder
import com.platform.agent.net.NetworkHealthProbe
import com.platform.agent.net.WsClient
import org.json.JSONObject
import java.io.File

object SystemStatsModule : ImplantModule {
    override val commandName = "sys_stats"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val actMgr = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        actMgr?.getMemoryInfo(memInfo)

        val statFs = StatFs(Environment.getDataDirectory().path)
        val totalStorage = statFs.blockCountLong * statFs.blockSizeLong
        val freeStorage = statFs.availableBlocksLong * statFs.blockSizeLong

        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, BatteryManager.BATTERY_STATUS_UNKNOWN)
            ?: BatteryManager.BATTERY_STATUS_UNKNOWN
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL

        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val powerSave = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            pm?.isPowerSaveMode ?: false
        } else false
        val interactive = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH) {
            pm?.isInteractive ?: true
        } else true

        val loadAvg = try {
            val raw = File("/proc/loadavg").readText().trim().split(Regex("\\s+"))
            JSONObject()
                .put("1m", raw.getOrNull(0)?.toDoubleOrNull() ?: -1.0)
                .put("5m", raw.getOrNull(1)?.toDoubleOrNull() ?: -1.0)
                .put("15m", raw.getOrNull(2)?.toDoubleOrNull() ?: -1.0)
        } catch (_: Exception) {
            JSONObject().put("1m", -1.0).put("5m", -1.0).put("15m", -1.0)
        }

        return JSONObject()
            .put("ok", true)
            .put("device_id", DeviceAuth.deviceId(context))
            .put("ts_ms", Clock.wallMillis())
            .put("uptime_ms", Clock.monotonicMillis())
            .put("cpu_cores", Runtime.getRuntime().availableProcessors())
            .put("load_avg", loadAvg)
            .put("memory", JSONObject()
                .put("total_bytes", memInfo.totalMem)
                .put("avail_bytes", memInfo.availMem)
                .put("low_memory", memInfo.lowMemory))
            .put("storage", JSONObject()
                .put("total_bytes", totalStorage)
                .put("avail_bytes", freeStorage))
            .put("power", JSONObject()
                .put("battery_pct", if (level >= 0 && scale > 0) (level * 100) / scale else -1)
                .put("charging", charging)
                .put("power_save", powerSave)
                .put("screen_interactive", interactive))
            .put("transport", JSONObject()
                .put("ws_connected", WsClient.current()?.isConnected() == true)
                .put("fallback_stage", FallbackLadder.currentStage().name)
                .put("network_validated", NetworkHealthProbe.isNetworkAvailable(context))
                .put("wifi", NetworkHealthProbe.isWifiConnected(context))
                .put("cellular", NetworkHealthProbe.isCellularConnected(context)))
    }
}
