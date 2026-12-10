package com.platform.agent

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.core.ConfigStore
import com.platform.agent.core.DeviceAuth
import com.platform.agent.oem.PermissionManager
import com.platform.agent.oem.PermissionSetupController

/**
 * Hidden enrollment / workspace setup surface.
 * Normal users live in Home / Arcade / Monitor; operators open this from the Settings entry.
 */
class AppSettingsActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = "Settings"
        setContentView(buildUi())
    }

    override fun onResume() {
        super.onResume()
        setContentView(buildUi())
    }

    private fun buildUi(): ScrollView {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 48, 48, 48)
        }
        fun line(t: String) {
            root.addView(TextView(this).apply {
                text = t
                setPadding(0, 0, 0, 16)
            })
        }
        line("Node: ${DeviceAuth.deviceId(this)}")
        line(
            if (DeviceAuth.isProvisioned(this)) "Enrollment: active"
            else "Enrollment: not configured"
        )
        val server = ConfigStore.getServerUrl(this)
        line("Server: ${server.ifBlank { "(none)" }}")
        line(PermissionSetupController.describeSetupState(this))
        line(
            if (PermissionManager.hasAllRuntimePermissions(this)) "Runtime permissions: granted"
            else "Runtime permissions: incomplete"
        )

        fun btn(label: String, block: () -> Unit) {
            root.addView(Button(this).apply {
                text = label
                setOnClickListener { block() }
            })
        }
        btn("Scan enrollment QR") {
            startActivity(Intent(this, QrProvisionActivity::class.java))
        }
        btn("Setup wizard") {
            startActivity(Intent(this, SetupWizardActivity::class.java))
        }
        btn("Permission setup") {
            startActivity(Intent(this, PermissionActivity::class.java))
        }
        btn("Back to home") {
            startActivity(Intent(this, HomeActivity::class.java))
            finish()
        }
        return ScrollView(this).apply { addView(root) }
    }
}
