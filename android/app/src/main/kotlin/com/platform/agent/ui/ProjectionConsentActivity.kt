package com.platform.agent.ui

import android.app.Activity
import android.content.Context
import android.media.projection.MediaProjectionManager
import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.core.Logx

class ProjectionConsentActivity : AppCompatActivity() {

    private val projectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        try {
            if (result.resultCode == Activity.RESULT_OK && result.data != null) {
                ProjectionGrant.setGrant(result.resultCode, result.data)
                Logx.i("ProjectionConsentActivity", "MediaProjection token captured")
            } else {
                ProjectionGrant.clear()
                Logx.w("ProjectionConsentActivity", "MediaProjection consent denied or cancelled")
            }
        } finally {
            finish()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        try {
            val mgr = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            projectionLauncher.launch(mgr.createScreenCaptureIntent())
        } catch (ex: Exception) {
            Logx.e("ProjectionConsentActivity", "consent launch failed", ex)
            finish()
        }
    }
}
