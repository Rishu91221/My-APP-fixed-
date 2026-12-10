package com.platform.agent.ui.arcade

import android.content.Context
import android.content.Intent

data class GameDescriptor(
    val id: String,
    val title: String,
    val description: String,
    val playable: Boolean,
)

/**
 * The single list of games. Adding a game means adding a descriptor here and, if it runs
 * in Godot, reusing GameActivity with a new game id. The Arcade screens do not change.
 */
object GameRegistry {

    val games: List<GameDescriptor> = listOf(
        GameDescriptor("rush", "MY-APP Rush", "Three lanes. Jump, slide, collect coins. Endless.", playable = true),
        GameDescriptor("reflex", "Reaction", "Tap when the screen turns green. Five rounds.", playable = true),
        GameDescriptor("car_racing", "Car Racing", "Three lanes of traffic. Change lanes, grab coins.", playable = true),
        GameDescriptor("puzzle", "Puzzle", "Slide and merge tiles on a 4x4 grid. Reach a high score.", playable = true),
        GameDescriptor("memory", "Memory", "Find all eight pairs in as few attempts as you can.", playable = true),
        GameDescriptor("chess", "Chess", "Play White against the computer. Full chess rules.", playable = true),
    )

    fun intentFor(context: Context, game: GameDescriptor): Intent? {
        if (!game.playable) return null
        return Intent(context, GameActivity::class.java)
            .putExtra(GameActivity.EXTRA_GAME_ID, game.id)
    }
}
