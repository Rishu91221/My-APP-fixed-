package com.platform.agent.ui.arcade

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.launch
import java.time.LocalDate

/** Arcade home: profile, daily reward, games, and links to the progress screens. */
class ArcadeActivity : AppCompatActivity() {

    private lateinit var repo: ArcadeRepository
    private lateinit var profileText: TextView
    private lateinit var bestText: TextView
    private lateinit var rewardText: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        repo = ArcadeRepository(this)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
        }
        root.addView(TextView(this).apply { text = "MY-APP Arcade"; textSize = 24f })

        profileText = TextView(this).apply { textSize = 16f; setPadding(0, 24, 0, 8) }
        root.addView(profileText)
        rewardText = TextView(this).apply { textSize = 15f; setPadding(0, 0, 0, 8) }
        root.addView(rewardText)
        bestText = TextView(this).apply { textSize = 15f; setPadding(0, 0, 0, 16) }
        root.addView(bestText)

        root.addView(sectionLabel("Play"))
        GameRegistry.games.forEach { root.addView(gameButton(it)) }

        root.addView(sectionLabel("Progress"))
        listOf(
            "Missions" to "missions",
            "Achievements" to "achievements",
            "Shop" to "shop",
            "Leaderboard" to "leaderboard",
            "History" to "history",
            "Settings" to "settings",
        ).forEach { (label, screen) ->
            root.addView(button(label) { openScreen(screen) })
        }

        setContentView(ScrollView(this).apply { addView(root) })

        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                repo.observeProfile().collect { p ->
                    profileText.text =
                        "Level ${p.level}  •  ${p.xpIntoLevel}/${p.xpForNextLevel} XP  •  ${p.coins} coins"
                }
            }
        }
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                repo.observeBest(ArcadeRepository.DEFAULT_GAME).collect { best ->
                    bestText.text = "Personal best (Rush): ${best ?: "no runs yet"}"
                }
            }
        }
        lifecycleScope.launch {
            val reward = repo.claimDailyReward(LocalDate.now().toEpochDay())
            rewardText.text = if (reward != null) {
                "Daily reward: +${reward.coins} coins (${reward.streak}-day streak)"
            } else {
                "Daily reward already claimed today"
            }
        }
    }

    private fun sectionLabel(title: String) = TextView(this).apply {
        text = title
        textSize = 18f
        setPadding(0, 32, 0, 8)
    }

    private fun button(label: String, onClick: () -> Unit) = Button(this).apply {
        text = label
        setOnClickListener { onClick() }
    }

    private fun gameButton(game: GameDescriptor) = button(
        if (game.playable) "${game.title}\n${game.description}"
        else "${game.title} (${game.description})"
    ) {
        GameRegistry.intentFor(this, game)?.let { startActivity(it) }
    }.apply { isEnabled = game.playable }

    private fun openScreen(screen: String) {
        startActivity(
            Intent(this, ArcadeScreenActivity::class.java)
                .putExtra(ArcadeScreenActivity.EXTRA_SCREEN, screen)
        )
    }
}
