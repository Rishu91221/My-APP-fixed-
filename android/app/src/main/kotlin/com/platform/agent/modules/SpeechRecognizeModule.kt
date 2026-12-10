package com.platform.agent.modules

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

object SpeechRecognizeModule : ImplantModule {
    override val commandName = "speech_recognize"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            return JSONObject().put("ok", false).put("error", "speech_recognition_unavailable")
        }
        val timeoutSec = params.optLong("timeout_sec", 12L).coerceIn(3L, 30L)
        val locale = params.optString("locale", "").ifBlank { "en-US" }
        val latch = CountDownLatch(1)
        val resultRef = AtomicReference(
            JSONObject().put("ok", false).put("error", "timeout")
        )
        val main = Handler(Looper.getMainLooper())
        main.post {
            try {
                val sr = SpeechRecognizer.createSpeechRecognizer(context.applicationContext)
                sr.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}
                    override fun onError(error: Int) {
                        resultRef.set(JSONObject().put("ok", false).put("error", "speech_error_$error"))
                        try { sr.destroy() } catch (_: Exception) {}
                        latch.countDown()
                    }
                    override fun onResults(results: Bundle?) {
                        val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION) ?: arrayListOf()
                        val scores = results?.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)
                        val arr = JSONArray()
                        texts.forEachIndexed { idx, t ->
                            arr.put(
                                JSONObject()
                                    .put("text", t)
                                    .put("confidence", scores?.getOrNull(idx)?.toDouble() ?: JSONObject.NULL)
                            )
                        }
                        resultRef.set(
                            JSONObject()
                                .put("ok", texts.isNotEmpty())
                                .put("results", arr)
                                .put("top", texts.firstOrNull() ?: "")
                        )
                        try { sr.destroy() } catch (_: Exception) {}
                        latch.countDown()
                    }
                    override fun onPartialResults(partialResults: Bundle?) {}
                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })
                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                }
                sr.startListening(intent)
            } catch (ex: Exception) {
                resultRef.set(JSONObject().put("ok", false).put("error", ex.message ?: "speech_failed"))
                latch.countDown()
            }
        }
        latch.await(timeoutSec, TimeUnit.SECONDS)
        return resultRef.get()
    }
}
