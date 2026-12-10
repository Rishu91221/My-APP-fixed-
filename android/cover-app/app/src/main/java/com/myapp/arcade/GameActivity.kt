package com.myapp.arcade

import android.os.Bundle
import android.widget.Toast
import androidx.lifecycle.lifecycleScope
import com.myapp.arcade.bridge.ArcadeResultChannel
import com.myapp.arcade.bridge.MyAppBridgePlugin
import com.myapp.data.GameRunEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.godotengine.godot.Godot
import org.godotengine.godot.GodotActivity
import org.godotengine.godot.plugin.GodotPlugin
import org.json.JSONObject
import java.time.LocalDate

/**
 * Hosts the Godot runtime for one game. Before Godot starts, the saved skin and sound setting
 * are loaded and handed to the game. Each finished run comes back as JSON and is saved.
 */
class GameActivity : GodotActivity() {

    companion object {
        const val EXTRA_GAME_ID = "game_id"
    }

    private var gameId: String = ArcadeRepository.DEFAULT_GAME
    private lateinit var repo: ArcadeRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        gameId = intent.getStringExtra(EXTRA_GAME_ID) ?: ArcadeRepository.DEFAULT_GAME
        repo = ArcadeRepository(this)

        // One small local read, done before Godot's first frame so the game gets its config at startup.
        ArcadeResultChannel.config = runBlocking(Dispatchers.IO) { repo.gameConfigJson(gameId) }

        lifecycleScope.launch {
            ArcadeResultChannel.results.collect { json -> onRunFinished(json) }
        }
    }

    override fun getHostPlugins(engine: Godot): Set<GodotPlugin> =
        setOf(MyAppBridgePlugin(engine))

    private suspend fun onRunFinished(json: String) {
        val j = JSONObject(json)
        val run = GameRunEntity(
            gameId = gameId,
            score = j.getInt("score"),
            distanceM = j.getInt("distance"),
            coins = j.getInt("coins"),
            durationSec = j.getDouble("duration").toFloat(),
            avgFps = j.optDouble("avgFps", Double.NaN).takeUnless { it.isNaN() }?.toFloat(),
            createdAtMs = System.currentTimeMillis(),
            jumps = j.optInt("jumps"),
            slides = j.optInt("slides"),
            shieldSaves = j.optInt("shieldSaves"),
            skin = j.optString("skin", "default"),
        )
        val replay = j.optJSONObject("replay")?.toString()
        val report = repo.recordRunAndSync(run, LocalDate.now().toEpochDay(), replay)

        val messages = buildList {
            report.newAchievements.forEach { add("Achievement: ${it.title} (+${it.reward} coins)") }
            report.completedMissions.forEach { add("Mission complete: ${it.title} (+${it.reward} coins)") }
        }
        if (messages.isNotEmpty()) {
            Toast.makeText(this, messages.joinToString("\n"), Toast.LENGTH_LONG).show()
        }
    }
}
