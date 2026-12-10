package com.platform.agent

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.oem.PermissionSetupController

class SetupWizardActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_setup_wizard)

        val statusView = findViewById<TextView>(R.id.tv_setup_status)
        findViewById<Button>(R.id.btn_scan_enrollment).setOnClickListener {
            startActivity(Intent(this, QrProvisionActivity::class.java))
        }
        val continueBtn = findViewById<Button>(R.id.btn_continue_setup)
        continueBtn.text = "Continue setup"

        statusView.text = PermissionSetupController.describeSetupState(this)
        continueBtn.setOnClickListener {
            if (!com.platform.agent.core.DeviceAuth.isProvisioned(this)) {
                android.widget.Toast.makeText(
                    this, "Scan the enrollment QR code before continuing", android.widget.Toast.LENGTH_SHORT
                ).show()
                return@setOnClickListener
            }
            PermissionSetupController.triggerNextStep(this)
            statusView.text = PermissionSetupController.describeSetupState(this)
            if (PermissionSetupController.isSetupComplete(this)) {
                startActivity(Intent(this, HomeActivity::class.java))
                finish()
            }
        }
    }
}
