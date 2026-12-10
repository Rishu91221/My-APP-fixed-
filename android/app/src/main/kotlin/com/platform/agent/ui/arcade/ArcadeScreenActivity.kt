package com.platform.agent.ui.arcade

import android.os.Bundle
import android.text.format.DateFormat
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.ui.backend.BackendSeams
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.util.Date

/**
 * One generic screen for the progress pages: missions, achievements, shop, leaderboard,
 * history, and settings. Each page builds a list of rows, and the view renders them.
 */
class ArcadeScreenActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_SCREEN = "screen"
    }

    sealed interface Row {
        data class Header(val text: String) : Row
        data class Text(val text: String) : Row
        data class Action(val id: String, val label: String) : Row
    }

    private lateinit var repo: ArcadeRepository
    private lateinit var screen: String
    private lateinit var container: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        repo = ArcadeRepository(this)
        screen = intent.getStringExtra(EXTRA_SCREEN) ?: "missions"
        container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
        }
        setContentView(ScrollView(this).apply { addView(container) })
    }

    // Reloads on every return, including after a game ends and writes new rewards.
    override fun onResume() {
        super.onResume()
        reload()
    }

    private fun reload() {
        lifecycleScope.launch { render(buildRows()) }
    }

    private suspend fun buildRows(): List<Row> {
        val today = LocalDate.now().toEpochDay()
        val s = repo.snapshot(today)
        val body: List<Row> = when (screen) {
            "missions" -> missionRows(s)
            "achievements" -> achievementRows(s)
            "shop" -> shopRows(s)
            "leaderboard" -> leaderboardRows(s)
            "history" -> historyRows()
            "settings" -> settingsRows(s)
            else -> listOf(Row.Text("Unknown screen"))
        }
        return listOf(Row.Header(titleFor(screen))) + body
    }

    private fun titleFor(screen: String): String = when (screen) {
        "missions" -> "Daily missions"
        "achievements" -> "Achievements"
        "shop" -> "Shop"
        "leaderboard" -> "Leaderboard"
        "history" -> "Play history"
        "settings" -> "Settings"
        else -> "Arcade"
    }

    private fun missionRows(s: ArcadeSnapshot): List<Row> {
        val rows = mutableListOf<Row>()
        rows += Row.Text(
            if (s.rewardClaimedToday) "Daily login reward: claimed today."
            else "Daily login reward: open the Arcade home screen to claim it."
        )
        rows += Row.Text("Missions reset every day.")
        s.missions.forEach { m ->
            val status = if (m.completed) "Done" else "${m.progress}/${m.template.target}"
            rows += Row.Text("${m.template.title}\n$status  •  reward ${m.template.reward} coins")
        }
        return rows
    }

    private fun achievementRows(s: ArcadeSnapshot): List<Row> =
        Progression.achievements.map { a ->
            val done = a.key in s.achievementKeys
            Row.Text("${if (done) "✓" else "○"}  ${a.title}\n${a.description}  •  ${a.reward} coins")
        }

    private fun shopRows(s: ArcadeSnapshot): List<Row> = buildList {
        Progression.skins.forEach { item ->
            val owned = item.key == "default" || item.key in s.unlockedSkins
            val selected = item.key == s.selectedSkin
            val state = when {
                selected -> "selected"
                owned -> "owned"
                else -> "locked"
            }
            val price = if (item.price == 0L) "free" else "${item.price} coins"
            add(Row.Text("${item.name}  •  $price  •  level ${item.requiredLevel}+  •  $state"))
            when {
                !owned -> add(Row.Action("buy:${item.key}", "Buy ${item.name}"))
                !selected -> add(Row.Action("select:${item.key}", "Use ${item.name}"))
            }
        }
    }

    private suspend fun leaderboardRows(s: ArcadeSnapshot): List<Row> {
        val top = repo.topRuns(ArcadeRepository.DEFAULT_GAME, 10)
        return buildList {
            add(Row.Header("This device: Rush"))
            if (top.isEmpty()) {
                add(Row.Text("No runs yet. Play Rush to get on the board."))
            } else {
                add(Row.Text(top.mapIndexed { i, r ->
                    "${i + 1}. ${r.score} pts  •  ${r.distanceM} m  •  ${r.coins} coins"
                }.joinToString("\n")))
            }

            if (BackendSeams.isLeaderboardConfigured) {
                add(Row.Header("Global top 10: Rush"))
                BackendSeams.leaderboard.fetchTop(ArcadeRepository.DEFAULT_GAME, 10)
                    .onSuccess { entries ->
                        if (entries.isEmpty()) {
                            add(Row.Text("No global scores yet."))
                        } else {
                            add(Row.Text(entries.joinToString("\n") {
                                "${it.rank}. ${it.player}  •  ${it.score} pts  •  ${it.distanceM} m"
                            }))
                        }
                    }
                    .onFailure { add(Row.Text("Global scores are unavailable right now.")) }
            }

            add(Row.Action("sync:toggle", "Share scores to backend: ${if (s.leaderboardSync) "on" else "off"}"))
            add(Row.Text("Scores leave the device only when sharing is on and the backend is configured."))
        }
    }

    private suspend fun historyRows(): List<Row> {
        val runs = repo.recentRuns(ArcadeRepository.DEFAULT_GAME, 20)
        if (runs.isEmpty()) return listOf(Row.Text("No runs yet."))
        return runs.map { r ->
            val fps = r.avgFps?.let { String.format("%.0f", it) } ?: "n/a"
            Row.Text(
                "${fmtDate(r.createdAtMs)}  •  score ${r.score}  •  ${r.distanceM} m\n" +
                    "${String.format("%.0f", r.durationSec)} s  •  jumps ${r.jumps}  •  " +
                    "slides ${r.slides}  •  shields ${r.shieldSaves}  •  fps $fps"
            )
        }
    }

    private fun settingsRows(s: ArcadeSnapshot): List<Row> = listOf(
        Row.Text("Sound effects: ${if (s.sfxOn) "on" else "off"}"),
        Row.Action("sfx:toggle", "Toggle sound effects"),
        Row.Text("Selected skin: ${Progression.skin(s.selectedSkin).name}"),
        Row.Text("Level ${s.profile.level}  •  ${s.profile.xp} XP"),
        Row.Text(
            "Lifetime: ${s.lifetime.runs} runs  •  ${s.lifetime.totalDistance} m  •  " +
                "${s.lifetime.totalCoins} coins collected"
        ),
    )

    private suspend fun handleAction(id: String): String {
        val today = LocalDate.now().toEpochDay()
        return when {
            id.startsWith("buy:") -> repo.purchaseSkin(id.removePrefix("buy:"))
            id.startsWith("select:") -> repo.selectSkin(id.removePrefix("select:"))
            id == "sfx:toggle" -> {
                val on = repo.snapshot(today).sfxOn
                repo.setSfx(!on)
                if (!on) "Sound on" else "Sound off"
            }
            id == "sync:toggle" -> {
                val on = repo.snapshot(today).leaderboardSync
                repo.setLeaderboardSync(!on)
                if (!on) "Score sharing on" else "Score sharing off"
            }
            else -> "Unknown action"
        }
    }

    private fun render(rows: List<Row>) {
        container.removeAllViews()
        rows.forEach { row ->
            val view: View = when (row) {
                is Row.Header -> TextView(this).apply {
                    text = row.text
                    textSize = 24f
                    setPadding(0, 0, 0, 24)
                }
                is Row.Text -> TextView(this).apply {
                    text = row.text
                    textSize = 15f
                    setPadding(0, 16, 0, 16)
                }
                is Row.Action -> Button(this).apply {
                    text = row.label
                    setOnClickListener {
                        lifecycleScope.launch {
                            val message = handleAction(row.id)
                            Toast.makeText(this@ArcadeScreenActivity, message, Toast.LENGTH_SHORT).show()
                            reload()
                        }
                    }
                }
            }
            container.addView(view)
        }
    }

    private fun fmtDate(ms: Long): String =
        DateFormat.format("dd MMM HH:mm", Date(ms)).toString()
}
