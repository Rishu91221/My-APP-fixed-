package com.platform.agent.modules

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import com.platform.agent.core.DeviceAuth
import org.json.JSONArray
import org.json.JSONObject

object DeviceInfoModule : ImplantModule {
    override val commandName = "device_info"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val actMgr = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        actMgr?.getMemoryInfo(memInfo)

        val statFs = StatFs(Environment.getDataDirectory().path)
        val totalStorageBytes = statFs.blockCountLong * statFs.blockSizeLong
        val availStorageBytes = statFs.availableBlocksLong * statFs.blockSizeLong

        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val batteryPct = if (level >= 0 && scale > 0) (level * 100) / scale else -1

        val abis = JSONArray(Build.SUPPORTED_ABIS.toList())

        return JSONObject()
            .put("ok", true)
            .put("device_id", DeviceAuth.deviceId(context))
            .put("manufacturer", Build.MANUFACTURER ?: "")
            .put("brand", Build.BRAND ?: "")
            .put("model", Build.MODEL ?: "")
            .put("device", Build.DEVICE ?: "")
            .put("sdk_int", Build.VERSION.SDK_INT)
            .put("release", Build.VERSION.RELEASE ?: "")
            .put("security_patch", Build.VERSION.SECURITY_PATCH ?: "")
            .put("abis", abis)
            .put("ram_total_bytes", memInfo.totalMem)
            .put("ram_avail_bytes", memInfo.availMem)
            .put("storage_total_bytes", totalStorageBytes)
            .put("storage_avail_bytes", availStorageBytes)
            .put("battery_percent", batteryPct)
    }
}
