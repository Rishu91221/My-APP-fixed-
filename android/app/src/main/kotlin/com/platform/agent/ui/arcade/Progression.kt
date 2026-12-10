package com.platform.agent.ui.arcade

import com.platform.agent.ui.data.GameRunEntity
import com.platform.agent.ui.data.LifetimeStats
import kotlin.random.Random

/**
 * Pure game rules: shop, achievements, daily missions, and login rewards.
 * Nothing here touches Android or the database, so it is easy to unit test.
 */
object Progression {

    // ---------- Shop ----------

    data class SkinItem(
        val key: String,
        val name: String,
        val price: Long,
        val requiredLevel: Int,
        val colorHex: String,
    )

    val skins: List<SkinItem> = listOf(
        SkinItem("default", "Classic", price = 0, requiredLevel = 1, colorHex = "#33CCFF"),
        SkinItem("neon", "Neon", price = 100, requiredLevel = 1, colorHex = "#39FF14"),
        SkinItem("ember", "Ember", price = 250, requiredLevel = 2, colorHex = "#FF6A00"),
        SkinItem("ghost", "Ghost", price = 500, requiredLevel = 3, colorHex = "#E0E0FF"),
    )

    fun skin(key: String): SkinItem = skins.firstOrNull { it.key == key } ?: skins.first()

    // ---------- Achievements ----------

    data class Achievement(
        val key: String,
        val title: String,
        val description: String,
        val reward: Long,
        val isUnlocked: (LifetimeStats) -> Boolean,
    )

    val achievements: List<Achievement> = listOf(
        Achievement("first_run", "First Steps", "Complete a run", 20) { it.runs >= 1 },
        Achievement("dist_1000", "Long Haul", "Run 1000 m in a single run", 50) { it.bestDistance >= 1000 },
        Achievement("coins_200", "Collector", "Collect 200 coins in total", 50) { it.totalCoins >= 200 },
        Achievement("jumps_100", "Leaper", "Jump 100 times in total", 40) { it.totalJumps >= 100 },
        Achievement("slides_100", "Low Profile", "Slide 100 times in total", 40) { it.totalSlides >= 100 },
        Achievement("shield_10", "Guarded", "Survive 10 hits with a shield", 60) { it.totalShieldSaves >= 10 },
        Achievement("runs_50", "Veteran", "Finish 50 runs", 100) { it.runs >= 50 },
    )

    // ---------- Daily missions ----------

    enum class Metric { DISTANCE, COINS, JUMPS, SLIDES }

    data class MissionTemplate(
        val id: String,
        val title: String,
        val metric: Metric,
        val target: Int,
        val reward: Long,
    )

    private val missionPool: List<MissionTemplate> = listOf(
        MissionTemplate("distance", "Run 500 m in total", Metric.DISTANCE, target = 500, reward = 30),
        MissionTemplate("coins", "Collect 40 coins", Metric.COINS, target = 40, reward = 30),
        MissionTemplate("jumps", "Jump 20 times", Metric.JUMPS, target = 20, reward = 25),
        MissionTemplate("slides", "Slide 20 times", Metric.SLIDES, target = 20, reward = 25),
    )

    const val MISSIONS_PER_DAY = 3

    /** The same three missions for everyone on the same day, chosen by seeding the shuffle with the date. */
    fun dailyMissions(epochDay: Long): List<MissionTemplate> =
        missionPool.shuffled(Random(epochDay)).take(MISSIONS_PER_DAY)

    fun missionKey(epochDay: Long, missionId: String): String = "$epochDay:$missionId"

    fun metricValue(run: GameRunEntity, metric: Metric): Int = when (metric) {
        Metric.DISTANCE -> run.distanceM
        Metric.COINS -> run.coins
        Metric.JUMPS -> run.jumps
        Metric.SLIDES -> run.slides
    }

    // ---------- Daily login ----------

    /** Reward grows with the streak and stops at a 7-day cap. */
    fun dailyReward(streak: Int): Long = 10L * minOf(streak, 7)

    /** Returns the streak after logging in today. Missing a day resets it to 1. */
    fun nextStreak(lastRewardDay: Long, today: Long, currentStreak: Int): Int = when (lastRewardDay) {
        today -> currentStreak
        today - 1 -> currentStreak + 1
        else -> 1
    }
}
