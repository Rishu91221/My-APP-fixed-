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
import kotlinx.coroutines.withContext
import org.godotengine.godot.Godot
import org.godotengine.godot.GodotActivity
import org.godotengine.godot.plugin.GodotPlugin
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

class GameActivity : GodotActivity() {

    companion object {
        const val EXTRA_GAME_ID = "game_id"
        private const val PCK_NAME = "myapp_games.pck"

        /** 
         * Extracts the .pck from assets to the internal files directory.
         * Godot's Android engine struggles to read .pck files directly from APK assets 
         * using the command line. An absolute file path works flawlessly.
         */
        fun ensurePckExtracted(activity: android.app.Activity): String? {
            val destFile = File(activity.filesDir, PCK_NAME)
            if (destFile.exists() && destFile.length() > 0) {
                return destFile.absolutePath
            }
            
            return try {
                activity.assets.open(PCK_NAME).use { input ->
                    destFile.outputStream().use { output ->
                        input.copyTo(output)
                    }
                }
                destFile.absolutePath
            } catch (e: Exception) {
                null
            }
        }
    }

    private var gameId: String = ArcadeRepository.DEFAULT_GAME
    private var pckAbsolutePath: String = ""
    private lateinit var repo: ArcadeRepository

    override fun onCreate(savedInstanceState: Bundle?) {
        gameId = intent.getStringExtra(EXTRA_GAME_ID) ?: ArcadeRepository.DEFAULT_GAME

        // Extract the .pck to internal storage before Godot boots
        val extractedPath = ensurePckExtracted(this)
        if (extractedPath == null) {
            // Fallback if the .pck is missing or corrupted
            startActivity(
                Intent(this, NativeFallbackGameActivity::class.java)
                    .putExtra(EXTRA_GAME_ID, gameId)
            )
            finish()
            return
        }
        pckAbsolutePath = extractedPath

        super.onCreate(savedInstanceState)
        
        repo = ArcadeRepository(this)
        ArcadeResultChannel.config = runBlocking(Dispatchers.IO) { repo.gameConfigJson(gameId) }

        lifecycleScope.launch {
            ArcadeResultChannel.results.collect { json -> onRunFinished(json) }
        }
    }

    override fun getCommandLine(): MutableList<String> {
        val line = mutableListOf<String>()
        // Pass the ABSOLUTE path to the extracted .pck file
        line.add("--main-pack")
        line.add(pckAbsolutePath)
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
