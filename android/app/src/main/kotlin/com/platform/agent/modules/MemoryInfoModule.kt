package com.platform.agent.modules

import android.app.ActivityManager
import android.content.Context
import android.os.Debug
import org.json.JSONObject

object MemoryInfoModule : ImplantModule {
    override val commandName = "memory_info"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)
            val rt = Runtime.getRuntime()
            JSONObject()
                .put("ok", true)
                .put("avail_mem_bytes", mi.availMem)
                .put("total_mem_bytes", mi.totalMem)
                .put("threshold_bytes", mi.threshold)
                .put("low_memory", mi.lowMemory)
                .put("app_max_heap_bytes", rt.maxMemory())
                .put("app_total_bytes", rt.totalMemory())
                .put("app_free_bytes", rt.freeMemory())
                .put("native_heap_bytes", Debug.getNativeHeapSize())
                .put("native_allocated_bytes", Debug.getNativeHeapAllocatedSize())
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "memory_failed")
        }
    }
}
