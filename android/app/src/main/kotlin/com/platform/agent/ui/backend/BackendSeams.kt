package com.platform.agent.ui.backend

/**
 * Seams to the existing backend. Nothing is sent until the app sets a real implementation
 * at startup, and the user has turned on the matching setting.
 *
 * Score and summary payloads are the only things that leave the device. Gameplay and
 * monitoring work fully offline.
 */
interface LeaderboardApi {
    /**
     * Server validates the score against the game's rules before it counts toward a leaderboard.
     * distanceM, coins and durationSec are the evidence it checks against.
     * Failures that are worth retrying (network, rate limit, server error) are returned as
     * ordinary failures. A score the server rejects for good is returned as [UploadRejected].
     */
    suspend fun submitScore(
        gameId: String,
        score: Int,
        distanceM: Int,
        coins: Int,
        durationSec: Float,
        createdAtMs: Long,
        replay: String? = null,
    ): Result<Unit>

    /** Top entries for a game, best first. Read-only, so it needs no consent switch. */
    suspend fun fetchTop(gameId: String, limit: Int): Result<List<RemoteScore>>
}

interface HealthReportApi {
    /** Payload contains only a health grade and warning names. It has no raw sensor readings. */
    suspend fun uploadHealthSummary(payloadJson: String): Result<Unit>

    /** Deletes every health summary stored for the signed-in user. */
    suspend fun deleteHealthSummaries(): Result<Unit>
}

data class RemoteScore(
    val rank: Int,
    val player: String,
    val score: Int,
    val distanceM: Int,
)

/** The server refused this upload for good (bad data, or it breaks a rule). Retrying will not help. */
class UploadRejected(message: String) : java.io.IOException(message)

object BackendSeams {

    @Volatile
    var leaderboard: LeaderboardApi = NotConfigured

    @Volatile
    var health: HealthReportApi = NotConfigured

    val isLeaderboardConfigured: Boolean get() = leaderboard !is NotConfigured
    val isHealthConfigured: Boolean get() = health !is NotConfigured

    /**
     * Call once at app startup with the existing backend's base URL and a token provider
     * (for example, the existing auth session). HTTPS is required, so tokens never travel in clear text.
     */
    fun configure(baseUrl: String, token: () -> String?) {
        require(baseUrl.startsWith("https://")) { "Backend URL must use HTTPS" }
        val backend = HttpBackend(baseUrl, token)
        leaderboard = backend
        health = backend
    }

    object NotConfigured : LeaderboardApi, HealthReportApi {
        private fun <T> notConfigured(): Result<T> =
            Result.failure(IllegalStateException("Backend is not configured"))

        override suspend fun submitScore(
            gameId: String,
            score: Int,
            distanceM: Int,
            coins: Int,
            durationSec: Float,
            createdAtMs: Long,
            replay: String?,
        ): Result<Unit> = notConfigured()

        override suspend fun fetchTop(gameId: String, limit: Int): Result<List<RemoteScore>> =
            notConfigured()

        override suspend fun uploadHealthSummary(payloadJson: String): Result<Unit> = notConfigured()

        override suspend fun deleteHealthSummaries(): Result<Unit> = notConfigured()
    }
}
