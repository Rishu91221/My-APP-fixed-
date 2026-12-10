package com.platform.agent

import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

/** @deprecated Single-APK home is [HomeActivity]. Kept so old intents still resolve. */
class CoverActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(Intent(this, HomeActivity::class.java))
        finish()
    }
}
