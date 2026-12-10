package com.platform.agent.modules

import android.content.Context
import android.speech.tts.TextToSpeech
import org.json.JSONObject
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

object TtsSpeakModule : ImplantModule {
    override val commandName = "tts_speak"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val text = params.optString("text", "").trim()
        if (text.isEmpty()) return JSONObject().put("ok", false).put("error", "missing_text")
        val latch = CountDownLatch(1)
        val ready = AtomicBoolean(false)
        var tts: TextToSpeech? = null
        return try {
            tts = TextToSpeech(context.applicationContext) { status ->
                ready.set(status == TextToSpeech.SUCCESS)
                latch.countDown()
            }
            latch.await(5, TimeUnit.SECONDS)
            val engine = tts
            if (engine == null || !ready.get()) {
                return JSONObject().put("ok", false).put("error", "tts_init_failed")
            }
            val localeTag = params.optString("locale", "").trim()
            if (localeTag.isNotEmpty()) {
                try {
                    engine.language = Locale.forLanguageTag(localeTag)
                } catch (_: Exception) {
                    engine.language = Locale.getDefault()
                }
            } else {
                engine.language = Locale.getDefault()
            }
            val utteranceId = "platform-${System.currentTimeMillis()}"
            val code = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, utteranceId)
            JSONObject()
                .put("ok", code == TextToSpeech.SUCCESS)
                .put("chars", text.length)
                .put("utterance_id", utteranceId)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "tts_failed")
        } finally {
            try {
                // Give a short window for playback to start, then release.
                Thread.sleep(300)
                tts?.shutdown()
            } catch (_: Exception) {
            }
        }
    }
}
