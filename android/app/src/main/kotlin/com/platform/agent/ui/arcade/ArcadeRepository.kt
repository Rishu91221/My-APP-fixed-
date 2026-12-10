package com.platform.agent.ui.arcade

import android.content.Context
import androidx.room.withTransaction
import com.platform.agent.ui.backend.ScoreUploadWorker
import com.platform.agent.ui.data.ArcadeDatabase
import com.platform.agent.ui.data.GameAchievementEntity
import com.platform.agent.ui.data.GameMissionEntity
import com.platform.agent.ui.data.GameProfileEntity
import com.platform.agent.ui.data.GameRunEntity
import com.platform.agent.ui.data.GameSettingEntity
import com.platform.agent.ui.data.GameUnlockEntity
import com.platform.agent.ui.data.LifetimeStats
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import org.json.JSONObject
import kotlin.math.floor
import kotlin.math.sqrt

/** Level L starts at 100 * (L-1)^2 XP. */
data class PlayerProfile(
    val level: Int,
    val xp: Long,
    val coins: Long,
    val xpIntoLevel: Long,
    val xpForNextLevel: Long,
) {
    companion object {
        fun from(entity: GameProfileEntity?): PlayerProfile {
            val xp = entity?.xp ?: 0L
            val coins = entity?.coins ?: 0L
            val level = 1 + floor(sqrt(xp / 100.0)).toInt()
            val levelStart = 100L * (level - 1) * (level - 1)
            val nextStart = 100L * level * level
            return PlayerProfile(level, xp, coins, xp - levelStart, nextStart - levelStart)
        }
    }
}

data class MissionView(
    val template: Progression.MissionTemplate,
    val progress: Int,
    val completed: Boolean,
)

data class ArcadeSnapshot(
    val profile: PlayerProfile,
    val lifetime: LifetimeStats,
    val achievementKeys: Set<String>,
    val unlockedSkins: Set<String>,
    val selectedSkin: String,
    val sfxOn: Boolean,
    val leaderboardSync: Boolean,
    val missions: List<MissionView>,
    val rewardClaimedToday: Boolean,
)

data class DailyRewardResult(val coins: Long, val streak: Int)

data class RunReport(
    val profile: PlayerProfile,
    val newAchievements: List<Progression.Achievement>,
    val completedMissions: List<Progression.MissionTemplate>,
)

/**
 * All game state changes go through here. Each change that touches several tables runs
 * in one transaction, so a crash cannot leave a half-updated profile.
 */
class ArcadeRepository(context: Context) {

    companion object {
        const val DEFAULT_GAME = "rush"
        const val KEY_SKIN = "skin.selected"
        const val KEY_SFX = "sfx"
        const val KEY_SYNC = "leaderboard.sync"
    }

    private val appContext = context.applicationContext
    private val db = ArcadeDatabase.get(context)
    private val dao = db.arcadeDao()

    fun observeProfile(): Flow<PlayerProfile> =
        dao.observeProfile().map { PlayerProfile.from(it) }

    fun observeBest(gameId: String): Flow<Int?> = dao.observeBest(gameId)

    suspend fun topRuns(gameId: String, limit: Int): List<GameRunEntity> =
        dao.topRuns(gameId, limit)

    suspend fun recentRuns(gameId: String, limit: Int): List<GameRunEntity> =
        dao.recentRuns(gameId, limit)

    suspend fun snapshot(today: Long): ArcadeSnapshot {
        val raw = dao.profile()
        val rows = dao.missionsForDay("$today:").associateBy { it.key }
        val missions = Progression.dailyMissions(today).map { t ->
            val row = rows[Progression.missionKey(today, t.id)]
            MissionView(t, row?.progress ?: 0, row?.completedAtMs != null)
        }
        return ArcadeSnapshot(
            profile = PlayerProfile.from(raw),
            lifetime = dao.lifetimeStats(),
            achievementKeys = dao.achievementKeys().toSet(),
            unlockedSkins = dao.unlockedItems().toSet() + "default",
            selectedSkin = dao.setting(KEY_SKIN) ?: "default",
            sfxOn = dao.setting(KEY_SFX) != "off",
            leaderboardSync = dao.setting(KEY_SYNC) == "on",
            missions = missions,
            rewardClaimedToday = raw?.lastRewardEpochDay == today,
        )
    }

    /** Returns null if today's reward was already claimed. */
    suspend fun claimDailyReward(today: Long): DailyRewardResult? = db.withTransaction {
        val current = dao.profile() ?: GameProfileEntity()
        if (current.lastRewardEpochDay == today) return@withTransaction null
        val streak = Progression.nextStreak(current.lastRewardEpochDay, today, current.loginStreak)
        val reward = Progression.dailyReward(streak)
        dao.upsertProfile(
            current.copy(
                coins = current.coins + reward,
                lastRewardEpochDay = today,
                loginStreak = streak,
            )
        )
        DailyRewardResult(reward, streak)
    }

    /** Returns a message for the user. Purchases check level and coins inside the transaction. */
    suspend fun purchaseSkin(key: String): String = db.withTransaction {
        val item = Progression.skins.firstOrNull { it.key == key }
            ?: return@withTransaction "Unknown skin"
        val owned = dao.unlockedItems().toSet()
        if (item.key == "default" || item.key in owned) {
            return@withTransaction "You already own ${item.name}"
        }
        val current = dao.profile() ?: GameProfileEntity()
        val level = PlayerProfile.from(current).level
        when {
            level < item.requiredLevel -> "${item.name} needs level ${item.requiredLevel}"
            current.coins < item.price -> "Not enough coins: ${item.name} costs ${item.price}"
            else -> {
                dao.insertUnlock(GameUnlockEntity(item.key, System.currentTimeMillis()))
                dao.upsertProfile(current.copy(coins = current.coins - item.price))
                "Purchased ${item.name}"
            }
        }
    }

    suspend fun selectSkin(key: String): String {
        val item = Progression.skins.firstOrNull { it.key == key } ?: return "Unknown skin"
        val owned = item.key == "default" || item.key in dao.unlockedItems()
        if (!owned) return "Buy ${item.name} first"
        dao.upsertSetting(GameSettingEntity(KEY_SKIN, item.key))
        return "${item.name} selected"
    }

    suspend fun setSfx(on: Boolean) =
        dao.upsertSetting(GameSettingEntity(KEY_SFX, if (on) "on" else "off"))

    suspend fun setLeaderboardSync(on: Boolean) {
        dao.upsertSetting(GameSettingEntity(KEY_SYNC, if (on) "on" else "off"))
        // Turning sharing off drops runs still waiting in the queue.
        if (!on) ScoreUploadWorker.cancelAll(appContext)
    }

    /**
     * Config the Godot game reads at startup through MyAppBridge.getConfig().
     * gameId lets one Godot build route to the right scene (see main_router.gd).
     */
    suspend fun gameConfigJson(gameId: String): String {
        val skin = Progression.skin(dao.setting(KEY_SKIN) ?: "default")
        return JSONObject()
            .put("gameId", gameId)
            .put("skinKey", skin.key)
            .put("skinColor", skin.colorHex)
            .put("sfx", dao.setting(KEY_SFX) != "off")
            .toString()
    }

    /**
     * Stores the run, unlocks achievements, and advances missions and the profile, all in one transaction.
     */
    suspend fun recordRun(run: GameRunEntity, today: Long): RunReport = db.withTransaction {
        val now = System.currentTimeMillis()
        dao.insertRun(run)
        var bonusCoins = 0L
        val xp = run.score / 10L + run.coins

        val stats = dao.lifetimeStats()
        val unlockedAchievements = dao.achievementKeys().toSet()
        val newAchievements = Progression.achievements.filter {
            it.key !in unlockedAchievements && it.isUnlocked(stats)
        }
        newAchievements.forEach { a ->
            dao.insertAchievement(GameAchievementEntity(a.key, now))
            bonusCoins += a.reward
        }

        val rows = dao.missionsForDay("$today:").associateBy { it.key }
        val completed = mutableListOf<Progression.MissionTemplate>()
        Progression.dailyMissions(today).forEach { t ->
            val key = Progression.missionKey(today, t.id)
            val row = rows[key] ?: GameMissionEntity(key, 0, t.target, null)
            if (row.completedAtMs == null) {
                val progress = minOf(row.target, row.progress + Progression.metricValue(run, t.metric))
                val done = progress >= row.target
                dao.upsertMission(row.copy(progress = progress, completedAtMs = if (done) now else null))
                if (done) {
                    completed += t
                    bonusCoins += t.reward
                }
            }
        }

        val current = dao.profile() ?: GameProfileEntity()
        val updated = current.copy(
            xp = current.xp + xp,
            coins = current.coins + run.coins + bonusCoins,
        )
        dao.upsertProfile(updated)
        RunReport(PlayerProfile.from(updated), newAchievements, completed)
    }

    /** Saves the run locally first. Sends the score only if the user has turned sharing on. */
    suspend fun recordRunAndSync(run: GameRunEntity, today: Long, replay: String? = null): RunReport {
        val report = recordRun(run, today)
        if (dao.setting(KEY_SYNC) == "on") {
            // Queued, not sent inline: the upload waits for a connection and retries on failure.
            ScoreUploadWorker.enqueue(
                context = appContext,
                gameId = run.gameId,
                score = run.score,
                distanceM = run.distanceM,
                coins = run.coins,
                durationSec = run.durationSec,
                createdAtMs = run.createdAtMs,
                replay = replay,
            )
        }
        return report
    }
}
