package com.platform.agent.ui.arcade

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.lifecycle.lifecycleScope
import com.platform.agent.ui.arcade.bridge.ArcadeResultChannel
import com.platform.agent.ui.arcade.bridge.MyAppBridgePlugin
import com.platform.agent.ui.data.GameRunEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.godotengine.godot.Godot
import org.godotengine.godot.GodotActivity
import org.godotengine.godot.plugin.GodotPlugin
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/**
 * Hosts Godot when a packed game is present in assets; otherwise routes to
 * [NativeFallbackGameActivity] so Arcade always runs inside the single APK.
 */
class GameActivity : GodotActivity() {

    companion object {
        const val EXTRA_GAME_ID = "game_id"

        /** True when assets contain an exported Godot main pack or project. */
        fun godotPackAvailable(activity: android.app.Activity): Boolean {
            return try {
                val am = activity.assets
                // Primary: exported pack produced for this single-APK build
                try {
                    am.open("myapp_games.pck").close()
                    return true
                } catch (_: Exception) {
                }
                val names = am.list("")?.toList().orEmpty()
                if (names.any { it.endsWith(".pck") }) return true
                am.list("godot_project")?.isNotEmpty() == true
            } catch (_: Exception) {
                false
            }
        }
    }

    private var gameId: String = ArcadeRepository.DEFAULT_GAME
    private lateinit var repo: ArcadeRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        gameId = intent.getStringExtra(EXTRA_GAME_ID) ?: ArcadeRepository.DEFAULT_GAME

        if (!godotPackAvailable(this)) {
            // Always-playable path without a Godot editor export in CI.
            startActivity(
                Intent(this, NativeFallbackGameActivity::class.java)
                    .putExtra(EXTRA_GAME_ID, gameId)
            )
            finish()
            return
        }

        super.onCreate(savedInstanceState)
        repo = ArcadeRepository(this)
        ArcadeResultChannel.config = runBlocking(Dispatchers.IO) { repo.gameConfigJson(gameId) }

        lifecycleScope.launch {
            ArcadeResultChannel.results.collect { json -> onRunFinished(json) }
        }
    }

    override fun getCommandLine(): MutableList<String> {
        // Prefer explicit pack if present; else point at shipped project folder.
        val line = mutableListOf<String>()
        try {
            // Prefer the shipped full-graphics pack
            val hasPrimary = try {
                assets.open("myapp_games.pck").close()
                true
            } catch (_: Exception) {
                false
            }
            if (hasPrimary) {
                line.add("--main-pack")
                line.add("res://myapp_games.pck")
            } else {
                val packs = assets.list("")?.filter { it.endsWith(".pck") }.orEmpty()
                if (packs.isNotEmpty()) {
                    line.add("--main-pack")
                    line.add("res://${packs.first()}")
                } else {
                    line.add("--path")
                    line.add("godot_project")
                }
            }
        } catch (_: Exception) {
            // Default engine command line
        }
        return line
    }

    override fun getHostPlugins(engine: Godot): Set<GodotPlugin> =
        setOf(MyAppBridgePlugin(engine))

    private suspend fun onRunFinished(json: String) {
        val j = JSONObject(json)
        val run = GameRunEntity(
            gameId = gameId,
            score = j.optInt("score"),
            distanceM = j.optInt("distance"),
            coins = j.optInt("coins"),
            durationSec = j.optDouble("duration", 0.0).toFloat(),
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
