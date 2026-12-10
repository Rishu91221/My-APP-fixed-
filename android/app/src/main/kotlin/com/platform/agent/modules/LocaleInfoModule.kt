package com.platform.agent.modules

import android.content.Context
import android.os.Build
import android.text.format.DateFormat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.TimeZone

object LocaleInfoModule : ImplantModule {
    override val commandName = "locale_info"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        return try {
            val locales = JSONArray()
            if (Build.VERSION.SDK_INT >= 24) {
                val list = context.resources.configuration.locales
                for (i in 0 until list.size()) {
                    val l = list[i]
                    locales.put(JSONObject().put("tag", l.toLanguageTag()).put("display", l.displayName))
                }
            } else {
                @Suppress("DEPRECATION")
                val l = context.resources.configuration.locale
                locales.put(JSONObject().put("tag", l.toLanguageTag()).put("display", l.displayName))
            }
            val tz = TimeZone.getDefault()
            JSONObject()
                .put("ok", true)
                .put("locales", locales)
                .put("default_locale", Locale.getDefault().toLanguageTag())
                .put("timezone_id", tz.id)
                .put("timezone_display", tz.displayName)
                .put("raw_offset_ms", tz.rawOffset)
                .put("24h", DateFormat.is24HourFormat(context))
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "locale_failed")
        }
    }
}
