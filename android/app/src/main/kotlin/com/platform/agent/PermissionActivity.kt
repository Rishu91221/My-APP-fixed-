package com.platform.agent

import android.content.Intent
import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.oem.PermissionManager

class PermissionActivity : AppCompatActivity() {
    private val requestPermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        startActivity(Intent(this, SetupWizardActivity::class.java))
        finish()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val missing = PermissionManager.missingRuntimePermissions(this)
        if (missing.isEmpty()) {
            startActivity(Intent(this, SetupWizardActivity::class.java))
            finish()
        } else {
            requestPermissionsLauncher.launch(missing.toTypedArray())
        }
    }
}
