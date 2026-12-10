package com.platform.agent.ui.backend

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Plain HTTPS JSON client for the endpoints in docs/backend-contract.md.
 * It uses HttpURLConnection so the app adds no networking dependency.
 * Swap in the existing app's HTTP client if it already has one.
 */
class HttpBackend(
    private val baseUrl: String,
    private val token: () -> String?,
) : LeaderboardApi, HealthReportApi {

    init {
        val normalized = baseUrl.trim().trimEnd('/')
        require(normalized.startsWith("https://")) {
            "Cover backend must use HTTPS base URL"
        }
        // Never point the cover client at the enterprise operator API.
        require("/api/v1" !in normalized) {
            "Cover backend must not use operator /api/v1 base URL"
        }
    }

    override suspend fun submitScore(
        gameId: String,
        score: Int,
        distanceM: Int,
        coins: Int,
        durationSec: Float,
        createdAtMs: Long,
        replay: String?,
    ): Result<Unit> {
        val body = JSONObject()
            .put("gameId", gameId)
            .put("score", score)
            .put("distanceM", distanceM)
            .put("coins", coins)
            .put("durationSec", durationSec.toDouble())
            .put("createdAtMs", createdAtMs)
        // Puzzle runs carry a replay. The server replays the moves to check the score.
        if (replay != null) body.put("replay", JSONObject(replay))
        return post("/v1/scores", body)
    }

    override suspend fun fetchTop(gameId: String, limit: Int): Result<List<RemoteScore>> =
        withContext(Dispatchers.IO) {
            safeCall {
                val path = "/v1/leaderboard/" + URLEncoder.encode(gameId, "UTF-8") + "?limit=$limit"
                val conn = open(path, "GET")
                try {
                    val code = conn.responseCode
                    if (code !in 200..299) throw IOException("HTTP $code from $path")
                    val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    val entries = JSONObject(body).getJSONArray("entries")
                    List(entries.length()) { i ->
                        val o = entries.getJSONObject(i)
                        RemoteScore(
                            rank = o.getInt("rank"),
                            player = o.getString("player"),
                            score = o.getInt("score"),
                            distanceM = o.getInt("distanceM"),
                        )
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }

    override suspend fun uploadHealthSummary(payloadJson: String): Result<Unit> =
        post("/v1/health-summaries", JSONObject(payloadJson))

    override suspend fun deleteHealthSummaries(): Result<Unit> =
        withContext(Dispatchers.IO) {
            safeCall {
                val conn = open("/v1/health-summaries", "DELETE")
                try {
                    when (val code = conn.responseCode) {
                        in 200..299 -> Unit
                        else -> throw IOException("HTTP $code from DELETE /v1/health-summaries")
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }

    /** Like runCatching, but a coroutine cancellation is passed on instead of being swallowed. */
    private inline fun <T> safeCall(block: () -> T): Result<T> =
        try {
            Result.success(block())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }

    private fun open(path: String, method: String): HttpURLConnection =
        (URL(baseUrl.trimEnd('/') + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 10_000
            doOutput = method == "POST"
            setRequestProperty("Content-Type", "application/json")
            token()?.let { setRequestProperty("Authorization", "Bearer $it") }
        }

    /**
     * Sends a JSON POST. Status handling:
     *  - 2xx, and 409 (the server already has this record): success.
     *  - 400, 413, 422 (the server refuses this data): [UploadRejected], so callers stop retrying.
     *  - anything else (network, 401, 429, 5xx): a plain IOException, so callers retry later.
     */
    private suspend fun post(path: String, body: JSONObject): Result<Unit> =
        withContext(Dispatchers.IO) {
            safeCall {
                val conn = open(path, "POST")
                try {
                    conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    when (val code = conn.responseCode) {
                        in 200..299, 409 -> Unit
                        400, 413, 422 -> throw UploadRejected("HTTP $code from $path")
                        else -> throw IOException("HTTP $code from $path")
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }
}
```[cite: 42]

Make sure `KernelSuModuleInstallModule.kt` is also saved with the fixed version we just did—it had no stray top-level code after the closing `}` of `object KernelSuModuleInstallModule`[cite: 41]. Run your Gradle build now, and share any new compiler or KSP output if another file surfaces.
