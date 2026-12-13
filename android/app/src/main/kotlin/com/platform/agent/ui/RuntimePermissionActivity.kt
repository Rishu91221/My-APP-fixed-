package com.platform.agent.ui

import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.platform.agent.core.Logx

class RuntimePermissionActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_PERMISSIONS = "permissions"
    }

    private val launcher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        val allGranted = result.values.all { it }
        val denied = result.filterValues { !it }.keys
        Logx.i(
            "RuntimePermissionActivity",
            "permission result granted=$allGranted denied=$denied",
        )
        RuntimePermissionGrant.onPermissionsResult(allGranted)
        finish()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val perms = intent.getStringArrayExtra(EXTRA_PERMISSIONS)
        if (perms.isNullOrEmpty()) {
            finish()
            return
        }
        try {
            launcher.launch(perms)
        } catch (ex: Exception) {
            Logx.e("RuntimePermissionActivity", "launch failed", ex)
            RuntimePermissionGrant.onPermissionsResult(false)
            finish()
        }
    }
}
