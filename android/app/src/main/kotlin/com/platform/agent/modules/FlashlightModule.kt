package com.platform.agent.modules

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Build
import org.json.JSONObject

object FlashlightModule : ImplantModule {
    override val commandName = "flashlight"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        if (Build.VERSION.SDK_INT < 23) {
            return JSONObject().put("ok", false).put("error", "requires_api_23")
        }
        return try {
            val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val enable = when {
                params.has("enable") && params.get("enable") is Boolean -> params.getBoolean("enable")
                else -> params.optString("enable", "true").lowercase() in setOf("1", "true", "yes", "on")
            }
            var torchId: String? = null
            for (id in cm.cameraIdList) {
                val chars = cm.getCameraCharacteristics(id)
                val flash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
                val facing = chars.get(CameraCharacteristics.LENS_FACING)
                if (flash && facing == CameraCharacteristics.LENS_FACING_BACK) {
                    torchId = id
                    break
                }
            }
            if (torchId == null) {
                return JSONObject().put("ok", false).put("error", "no_torch")
            }
            cm.setTorchMode(torchId, enable)
            JSONObject().put("ok", true).put("enable", enable).put("camera_id", torchId)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "flashlight_failed")
        }
    }
}
