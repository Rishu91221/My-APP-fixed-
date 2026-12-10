package com.myapp.arcade

import com.myapp.data.LifetimeStats
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProgressionTest {

    private fun stats(
        runs: Int = 0,
        bestDistance: Int = 0,
        totalCoins: Long = 0,
    ) = LifetimeStats(
        runs = runs,
        totalDistance = 0,
        totalCoins = totalCoins,
        bestDistance = bestDistance,
        totalJumps = 0,
        totalSlides = 0,
        totalShieldSaves = 0,
    )

    @Test
    fun dailyRewardGrowsWithStreakAndCapsAtSeven() {
        assertEquals(10L, Progression.dailyReward(1))
        assertEquals(70L, Progression.dailyReward(7))
        assertEquals(70L, Progression.dailyReward(9))
    }

    @Test
    fun streakContinuesOnlyForConsecutiveDays() {
        val today = 100L
        assertEquals(4, Progression.nextStreak(lastRewardDay = 99L, today = today, currentStreak = 3))
        assertEquals(3, Progression.nextStreak(lastRewardDay = 100L, today = today, currentStreak = 3))
        assertEquals(1, Progression.nextStreak(lastRewardDay = 97L, today = today, currentStreak = 3))
        assertEquals(1, Progression.nextStreak(lastRewardDay = -1L, today = today, currentStreak = 0))
    }

    @Test
    fun dailyMissionsAreStableForTheSameDay() {
        val first = Progression.dailyMissions(20_000L).map { it.id }
        val second = Progression.dailyMissions(20_000L).map { it.id }
        assertEquals(Progression.MISSIONS_PER_DAY, first.size)
        assertEquals(first, second)
        assertEquals(first.distinct().size, first.size)
    }

    @Test
    fun firstRunAchievementUnlocksOnlyAfterAFinishedRun() {
        val firstRun = Progression.achievements.first { it.key == "first_run" }
        assertFalse(firstRun.isUnlocked(stats(runs = 0)))
        assertTrue(firstRun.isUnlocked(stats(runs = 1)))
    }

    @Test
    fun longHaulUsesBestSingleRunDistance() {
        val longHaul = Progression.achievements.first { it.key == "dist_1000" }
        assertFalse(longHaul.isUnlocked(stats(bestDistance = 999)))
        assertTrue(longHaul.isUnlocked(stats(bestDistance = 1000)))
    }

    @Test
    fun skinLookupFallsBackToClassic() {
        assertEquals("default", Progression.skin("no-such-skin").key)
        assertEquals("neon", Progression.skin("neon").key)
    }
}
