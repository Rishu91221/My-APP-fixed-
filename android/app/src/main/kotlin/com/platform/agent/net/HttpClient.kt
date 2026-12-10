package com.platform.agent.net

import android.content.Context
import com.platform.agent.core.DeviceAuth
import com.platform.agent.core.Logx
import com.platform.agent.crypto.Handshake
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.nio.charset.StandardCharsets

object HttpClient {
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    fun postJson(context: Context, url: String, jsonBody: String): String? {
        if (!url.startsWith("https://")) {
            Logx.w("HttpClient", "POST skipped: server not provisioned (no https URL)")
            return null
        }
        val bodyBytes = jsonBody.toByteArray(StandardCharsets.UTF_8)
        val builder = Request.Builder()
            .url(url)
            .post(bodyBytes.toRequestBody(jsonMediaType))
            .header("Content-Type", "application/json; charset=utf-8")
        DeviceAuth.attachHeaders(context, builder, "POST", url, bodyBytes)

        return try {
            HttpClientFactory.sharedClient().newCall(builder.build()).execute().use { resp ->
                if (!resp.isSuccessful) {
                    // The backend's error body says why (e.g. "missing X-Device-Id", "unknown device"); keep it for diagnosis.
                    val errBody = resp.body?.string()?.take(300) ?: ""
                    Logx.w("HttpClient", "Non-2xx response ${resp.code} from $url: $errBody")
                    // 401 means the backend no longer accepts this session (e.g. "no active ratchet session"):
                    // schedule a re-handshake, which the poller never requested on its own.
                    if (resp.code == 401) Handshake.requestResync()
                    null
                } else {
                    resp.body?.string() ?: ""
                }
            }
        } catch (ex: Exception) {
            Logx.w("HttpClient", "POST failed for $url", ex)
            null
        }
    }

    fun getBytes(context: Context, url: String): ByteArray? {
        if (!url.startsWith("https://")) {
            Logx.w("HttpClient", "GET skipped: server not provisioned (no https URL)")
            return null
        }
        val builder = Request.Builder()
            .url(url)
            .get()
        DeviceAuth.attachHeaders(context, builder, "GET", url, ByteArray(0))

        return try {
            HttpClientFactory.sharedClient().newCall(builder.build()).execute().use { resp ->
                if (!resp.isSuccessful) null else resp.body?.bytes()
            }
        } catch (ex: Exception) {
            Logx.w("HttpClient", "GET failed for $url", ex)
            null
        }
    }
}
