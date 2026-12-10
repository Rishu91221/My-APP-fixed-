package com.platform.agent.ui.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** Single-row table: the local player profile. The row id is always 1. */
@Entity(tableName = "game_profiles")
data class GameProfileEntity(
    @PrimaryKey val id: Int = 1,
    val xp: Long = 0,
    val coins: Long = 0,
    val lastRewardEpochDay: Long = -1,
    val loginStreak: Int = 0,
)

/** One finished run. Doubles as play history and the source of personal bests and lifetime totals. */
@Entity(
    tableName = "game_scores",
    indices = [Index(value = ["gameId", "score"]), Index("createdAtMs")],
)
data class GameRunEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val gameId: String,
    val score: Int,
    val distanceM: Int,
    val coins: Int,
    val durationSec: Float,
    val avgFps: Float?,
    val createdAtMs: Long,
    val jumps: Int = 0,
    val slides: Int = 0,
    val shieldSaves: Int = 0,
    val skin: String = "default",
)

/** Purchased items, keyed by item key (for example "neon"). */
@Entity(tableName = "game_unlocks")
data class GameUnlockEntity(
    @PrimaryKey val itemKey: String,
    val unlockedAtMs: Long,
)

@Entity(tableName = "game_achievements")
data class GameAchievementEntity(
    @PrimaryKey val key: String,
    val unlockedAtMs: Long,
)

/** Daily mission progress. The key is "<epochDay>:<missionId>", so each day starts fresh. */
@Entity(tableName = "game_missions")
data class GameMissionEntity(
    @PrimaryKey val key: String,
    val progress: Int,
    val target: Int,
    val completedAtMs: Long?,
)

@Entity(tableName = "game_settings")
data class GameSettingEntity(
    @PrimaryKey val key: String,
    val value: String,
)

/** Lifetime totals computed from game_scores. Room maps the column aliases to these fields. */
data class LifetimeStats(
    val runs: Int,
    val totalDistance: Long,
    val totalCoins: Long,
    val bestDistance: Int,
    val totalJumps: Long,
    val totalSlides: Long,
    val totalShieldSaves: Long,
)

@Dao
interface ArcadeDao {

    @Query("SELECT * FROM game_profiles WHERE id = 1")
    fun observeProfile(): Flow<GameProfileEntity?>

    @Query("SELECT * FROM game_profiles WHERE id = 1")
    suspend fun profile(): GameProfileEntity?

    @Upsert
    suspend fun upsertProfile(profile: GameProfileEntity)

    @Insert
    suspend fun insertRun(run: GameRunEntity)

    @Query("SELECT MAX(score) FROM game_scores WHERE gameId = :gameId")
    fun observeBest(gameId: String): Flow<Int?>

    @Query("SELECT * FROM game_scores WHERE gameId = :gameId ORDER BY score DESC LIMIT :limit")
    suspend fun topRuns(gameId: String, limit: Int): List<GameRunEntity>

    @Query("SELECT * FROM game_scores WHERE gameId = :gameId ORDER BY createdAtMs DESC LIMIT :limit")
    suspend fun recentRuns(gameId: String, limit: Int): List<GameRunEntity>

    @Query(
        """
        SELECT COUNT(*) AS runs,
               COALESCE(SUM(distanceM), 0) AS totalDistance,
               COALESCE(SUM(coins), 0) AS totalCoins,
               COALESCE(MAX(distanceM), 0) AS bestDistance,
               COALESCE(SUM(jumps), 0) AS totalJumps,
               COALESCE(SUM(slides), 0) AS totalSlides,
               COALESCE(SUM(shieldSaves), 0) AS totalShieldSaves
        FROM game_scores
        """
    )
    suspend fun lifetimeStats(): LifetimeStats

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertUnlock(unlock: GameUnlockEntity): Long

    @Query("SELECT itemKey FROM game_unlocks")
    suspend fun unlockedItems(): List<String>

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAchievement(achievement: GameAchievementEntity): Long

    @Query("SELECT key FROM game_achievements")
    suspend fun achievementKeys(): List<String>

    @Upsert
    suspend fun upsertMission(mission: GameMissionEntity)

    @Query("SELECT * FROM game_missions WHERE key LIKE :prefix || '%'")
    suspend fun missionsForDay(prefix: String): List<GameMissionEntity>

    @Upsert
    suspend fun upsertSetting(setting: GameSettingEntity)

    @Query("SELECT value FROM game_settings WHERE key = :key")
    suspend fun setting(key: String): String?
}

/**
 * Schema version 1. Nothing has shipped yet, so the schema is still being finalized.
 * Once a release exists, every later change needs a Migration here.
 */
@Database(
    entities = [
        GameProfileEntity::class,
        GameRunEntity::class,
        GameUnlockEntity::class,
        GameAchievementEntity::class,
        GameMissionEntity::class,
        GameSettingEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class ArcadeDatabase : RoomDatabase() {

    abstract fun arcadeDao(): ArcadeDao

    companion object {
        @Volatile
        private var instance: ArcadeDatabase? = null

        fun get(context: Context): ArcadeDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    ArcadeDatabase::class.java,
                    "arcade.db",
                ).build().also { instance = it }
            }
    }
}
