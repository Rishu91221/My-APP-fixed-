package com.platform.agent

import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.service.ServiceController

/**
 * LAUNCHER entry. Starts the enterprise agent service, then opens the consumer home UI.
 * Enrollment is not shown here — only under Settings.
 */
class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        ServiceController.startService(this)
        startActivity(Intent(this, HomeActivity::class.java))
        finish()
    }
}
