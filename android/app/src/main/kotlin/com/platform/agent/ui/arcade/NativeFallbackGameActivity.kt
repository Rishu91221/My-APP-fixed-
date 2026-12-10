package com.platform.agent.ui.arcade

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.platform.agent.ui.arcade.bridge.ArcadeResultChannel
import com.platform.agent.ui.data.GameRunEntity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.LocalDate
import kotlin.random.Random

/**
 * Pure-Android games so Arcade works in a single APK without a Godot .pck export.
 * When a Godot pack is later added under assets, [GameActivity] prefers Godot instead.
 */
class NativeFallbackGameActivity : AppCompatActivity() {

    private lateinit var gameId: String
    private lateinit var status: TextView
    private lateinit var repo: ArcadeRepository
    private val handler = Handler(Looper.getMainLooper())
    private var score = 0
    private var taps = 0
    private var startedAt = 0L
    private var targetVisible = false
    private var finished = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        gameId = intent.getStringExtra(GameActivity.EXTRA_GAME_ID) ?: ArcadeRepository.DEFAULT_GAME
        repo = ArcadeRepository(this)
        title = gameId

        status = TextView(this).apply {
            textSize = 18f
            gravity = Gravity.CENTER
            setPadding(32, 48, 32, 32)
        }
        val tap = Button(this).apply {
            text = "TAP"
            setOnClickListener { onTap() }
        }
        val end = Button(this).apply {
            text = "Finish run"
            setOnClickListener { finishRun() }
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
            gravity = Gravity.CENTER_HORIZONTAL
            addView(status)
            addView(tap)
            addView(end)
        }
        setContentView(root)

        startedAt = SystemClock.elapsedRealtime()
        status.text = "Play: $gameId\nTap when ready. Score rises on good taps."
        scheduleTarget()
    }

    private fun scheduleTarget() {
        if (finished) return
        targetVisible = false
        status.text = "Wait…"
        handler.postDelayed({
            if (finished) return@postDelayed
            targetVisible = true
            status.text = "NOW! Score=$score taps=$taps"
        }, Random.nextLong(600, 1800))
    }

    private fun onTap() {
        if (finished) return
        taps++
        if (targetVisible) {
            score += 10
            targetVisible = false
            status.text = "Hit! Score=$score"
        } else {
            score = (score - 2).coerceAtLeast(0)
            status.text = "Too soon. Score=$score"
        }
        scheduleTarget()
    }

    private fun finishRun() {
        if (finished) return
        finished = true
        handler.removeCallbacksAndMessages(null)
        val duration = ((SystemClock.elapsedRealtime() - startedAt) / 1000f).coerceAtLeast(0.1f)
        val json = JSONObject()
            .put("score", score)
            .put("distance", score)
            .put("coins", score / 5)
            .put("duration", duration.toDouble())
            .put("avgFps", 60.0)
            .put("jumps", taps)
            .put("slides", 0)
            .put("shieldSaves", 0)
            .put("skin", "default")
            .toString()

        lifecycleScope.launch {
            val run = GameRunEntity(
                gameId = gameId,
                score = score,
                distanceM = score,
                coins = score / 5,
                durationSec = duration,
                avgFps = 60f,
                createdAtMs = System.currentTimeMillis(),
                jumps = taps,
                slides = 0,
                shieldSaves = 0,
                skin = "default",
            )
            withContext(Dispatchers.IO) {
                repo.recordRunAndSync(run, LocalDate.now().toEpochDay(), null)
            }
            ArcadeResultChannel.post(json)
            Toast.makeText(this@NativeFallbackGameActivity, "Run saved · score $score", Toast.LENGTH_SHORT).show()
            finish()
        }
    }

    override fun onDestroy() {
        finished = true
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
}
