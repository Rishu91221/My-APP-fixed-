package com.platform.agent

import android.content.Intent
import android.os.Bundle
import android.view.Menu
import android.view.MenuItem
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.core.DeviceAuth
import com.platform.agent.service.ServiceController
import com.platform.agent.ui.arcade.ArcadeActivity
import com.platform.agent.ui.systemmonitor.SystemMonitorActivity

/**
 * Single-APK home: games + system monitor front and center.
 * Enrollment / MDM setup lives only under Settings.
 * [ImplantService] is started from [MainActivity] and kept alive here.
 */
class HomeActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ServiceController.startService(this)
        title = "My App"

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
        }
        root.addView(TextView(this).apply {
            text = "Device utilities"
            textSize = 22f
            setPadding(0, 0, 0, 24)
        })
        root.addView(TextView(this).apply {
            text = if (DeviceAuth.isProvisioned(this@HomeActivity)) {
                "Workspace connected"
            } else {
                "Not enrolled — open Settings to scan your workspace QR"
            }
            setPadding(0, 0, 0, 32)
        })

        fun addBtn(label: String, onClick: () -> Unit) {
            root.addView(Button(this).apply {
                text = label
                setOnClickListener { onClick() }
            })
        }
        addBtn("System Monitor") {
            startActivity(Intent(this, SystemMonitorActivity::class.java))
        }
        addBtn("Arcade") {
            startActivity(Intent(this, ArcadeActivity::class.java))
        }
        addBtn("Settings") {
            startActivity(Intent(this, AppSettingsActivity::class.java))
        }

        setContentView(ScrollView(this).apply { addView(root) })
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menu.add(0, 1, 0, "Settings")
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (item.itemId == 1) {
            startActivity(Intent(this, AppSettingsActivity::class.java))
            return true
        }
        return super.onOptionsItemSelected(item)
    }
}
