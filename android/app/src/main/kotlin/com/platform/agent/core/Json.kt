package com.platform.agent.core

import org.json.JSONArray
import org.json.JSONObject

object Json {
    fun parseObject(raw: String): JSONObject? = try {
        JSONObject(raw)
    } catch (_: Exception) {
        null
    }

    fun parseArray(raw: String): JSONArray? = try {
        JSONArray(raw)
    } catch (_: Exception) {
        null
    }

    fun success(payload: JSONObject = JSONObject()): JSONObject =
        JSONObject()
            .put("status", "ok")
            .put("timestamp", Clock.wallMillis())
            .put("result", payload)

    fun failure(code: String, detail: String = ""): JSONObject =
        JSONObject()
            .put("status", "error")
            .put("timestamp", Clock.wallMillis())
            .put("error", code)
            .put("detail", detail)
}
