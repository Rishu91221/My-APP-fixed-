package com.platform.agent.ui.backend

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.ListenableWorker.Result
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.platform.agent.ui.data.ArcadeDatabase
import java.util.concurrent.TimeUnit

/**
 * Sends one finished run to the leaderboard. Runs go through ONE chained queue, in the order
 * they finished. The server rejects a run older than the account's last accepted run, so
 * uploads must not overtake each other when a retry is waiting.
 *
 * A worker never returns failure. That would stop the whole chain, so rejected or abandoned
 * runs are dropped with success. The user's sharing setting is checked again on every run.
 */
class ScoreUploadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val dao = ArcadeDatabase.get(applicationContext).arcadeDao()
        if (dao.setting(SYNC_KEY) != "on") return Result.success()
        if (!BackendSeams.isLeaderboardConfigured) {
            return if (runAttemptCount >= MAX_ATTEMPTS) Result.success() else Result.retry()
        }

        val input = inputData
        val gameId = input.getString(KEY_GAME) ?: return Result.success()
        val replay = input.getString(KEY_REPLAY)?.takeIf { it.isNotEmpty() }
        val upload = BackendSeams.leaderboard.submitScore(
            gameId = gameId,
            score = input.getInt(KEY_SCORE, 0),
            distanceM = input.getInt(KEY_DISTANCE, 0),
            coins = input.getInt(KEY_COINS, 0),
            durationSec = input.getFloat(KEY_DURATION, 0f),
            createdAtMs = input.getLong(KEY_CREATED, 0L),
            replay = replay,
        )
        if (upload.isSuccess) return Result.success()

        return when {
            upload.exceptionOrNull() is UploadRejected -> Result.success()   // the server will never accept this run
            runAttemptCount >= MAX_ATTEMPTS -> Result.success()              // give up after a long outage
            else -> Result.retry()                                           // network, rate limit, or server error
        }
    }

    companion object {
        private const val KEY_GAME = "gameId"
        private const val KEY_SCORE = "score"
        private const val KEY_DISTANCE = "distanceM"
        private const val KEY_COINS = "coins"
        private const val KEY_DURATION = "durationSec"
        private const val KEY_CREATED = "createdAtMs"
        private const val KEY_REPLAY = "replay"
        private const val MAX_ATTEMPTS = 12
        private const val SYNC_KEY = "leaderboard.sync"
        private const val QUEUE = "score-queue"

        /** Queues one run at the end of the chain. The server also rejects duplicates by (user, game, createdAtMs). */
        fun enqueue(
            context: Context,
            gameId: String,
            score: Int,
            distanceM: Int,
            coins: Int,
            durationSec: Float,
            createdAtMs: Long,
            replay: String? = null,
        ) {
            val request = OneTimeWorkRequestBuilder<ScoreUploadWorker>()
                .setInputData(
                    workDataOf(
                        KEY_GAME to gameId,
                        KEY_SCORE to score,
                        KEY_DISTANCE to distanceM,
                        KEY_COINS to coins,
                        KEY_DURATION to durationSec,
                        KEY_CREATED to createdAtMs,
                        KEY_REPLAY to (replay ?: ""),
                    ),
                )
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build(),
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context)
                .beginUniqueWork(QUEUE, ExistingWorkPolicy.APPEND, request)
                .enqueue()
        }

        /** Drops every queued run. Called when the user turns score sharing off. */
        fun cancelAll(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(QUEUE)
        }
    }
}
