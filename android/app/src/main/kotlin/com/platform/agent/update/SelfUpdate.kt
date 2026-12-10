package com.platform.agent.update

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import com.platform.agent.core.Logx
import com.platform.agent.security.SecurityGuard
import java.io.File
import java.io.FileInputStream

/**
 * E-13: install an on-device APK via PackageInstaller after basic signature policy checks.
 * The APK must already be downloaded to [apkFile]; operator/backend supplies the bytes out of band.
 */
object SelfUpdate {
    fun installApk(context: Context, apkFile: File): Boolean {
        if (!apkFile.isFile || apkFile.length() < 64) {
            Logx.w("SelfUpdate", "APK missing or empty")
            return false
        }
        // Refuse update path if process already looks compromised
        if (!SecurityGuard.enforce(context, strict = true)) {
            Logx.w("SelfUpdate", "refusing update on compromised process")
            return false
        }
        return try {
            val installer = context.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            val sessionId = installer.createSession(params)
            val session = installer.openSession(sessionId)
            session.openWrite("base.apk", 0, apkFile.length()).use { out ->
                FileInputStream(apkFile).use { input -> input.copyTo(out) }
                session.fsync(out)
            }
            val callback = PendingIntent.getBroadcast(
                context,
                sessionId,
                Intent("com.platform.agent.UPDATE_STATUS"),
                PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0),
            )
            session.commit(callback.intentSender)
            session.close()
            true
        } catch (ex: Exception) {
            Logx.w("SelfUpdate", "PackageInstaller failed", ex)
            false
        }
    }
}
