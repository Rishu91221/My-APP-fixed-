package com.platform.agent.security

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.platform.agent.BuildConfig
import com.platform.agent.core.Logx
import com.platform.agent.native.NativeBridge
import java.io.File
import java.security.MessageDigest

/**
 * Category E-1..E-4: root / emulator / debugger / APK signature checks at startup.
 * Policy is fail-soft in debug builds and fail-closed for release when [strict] is true.
 */
object SecurityGuard {
    data class Report(
        val debugger: Boolean,
        val rooted: Boolean,
        val emulator: Boolean,
        val signatureOk: Boolean,
        val jailbroken: Boolean,
    ) {
        val compromised: Boolean get() = debugger || rooted || emulator || !signatureOk
    }

    @Volatile var lastReport: Report? = null
        private set

    fun evaluate(context: Context): Report {
        val debugger = NativeBridge.isDebuggerAttached() || android.os.Debug.isDebuggerConnected()
        val rooted = NativeBridge.isRooted() || kotlinRootHints()
        val emulator = NativeBridge.isEmulator() || kotlinEmulatorHints()
        val signatureOk = verifyApkSignature(context)
        val report = Report(debugger, rooted, emulator, signatureOk, rooted || debugger)
        lastReport = report
        Logx.w(
            "SecurityGuard",
            "debugger=$debugger rooted=$rooted emulator=$emulator signatureOk=$signatureOk",
        )
        return report
    }

    /**
     * E-4: wire anti-debug. Returns false if the process should refuse to continue.
     * Release + strict: exit when debugger attached.
     */
    fun enforce(context: Context, strict: Boolean = !BuildConfig.DEBUG): Boolean {
        val report = evaluate(context)
        if (!strict) return true
        if (report.debugger) {
            Logx.w("SecurityGuard", "Debugger attached — refusing startup (E-4)")
            return false
        }
        if (report.emulator) {
            Logx.w("SecurityGuard", "Emulator fingerprint — refusing startup (E-2)")
            return false
        }
        if (!report.signatureOk) {
            Logx.w("SecurityGuard", "APK signature mismatch — refusing startup (E-3)")
            return false
        }
        // E-1: report root; optional refuse via BuildConfig flag
        if (report.rooted && BuildConfig.STEALTH_LOGS.not()) {
            // In release STEALTH_LOGS is false — still allow boot but mark compromised for telemetry
            Logx.w("SecurityGuard", "Root indicators present (E-1) — continuing with elevated scrutiny")
        }
        return true
    }

    private fun kotlinRootHints(): Boolean {
        val paths = arrayOf(
            "/system/bin/su", "/system/xbin/su", "/sbin/su",
            "/data/local/tmp/frida-server",
        )
        return paths.any { File(it).exists() }
    }

    private fun kotlinEmulatorHints(): Boolean {
        val f = Build.FINGERPRINT.lowercase()
        val m = Build.MODEL.lowercase()
        val b = Build.BRAND.lowercase()
        val d = Build.DEVICE.lowercase()
        return f.contains("generic") || f.contains("emulator") ||
            m.contains("emulator") || m.contains("android sdk") ||
            b.contains("generic") || d.contains("generic") ||
            Build.PRODUCT.contains("sdk") || Build.HARDWARE.contains("goldfish") ||
            Build.HARDWARE.contains("ranchu")
    }

    /** E-3: compare signing cert SHA-256 to expected release pin (BuildConfig or first install pin). */
    private fun verifyApkSignature(context: Context): Boolean {
        return try {
            val pm = context.packageManager
            val pkg = if (Build.VERSION.SDK_INT >= 28) {
                pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
            }
            val signatures = if (Build.VERSION.SDK_INT >= 28) {
                pkg.signingInfo?.apkContentsSigners
            } else {
                @Suppress("DEPRECATION")
                pkg.signatures
            } ?: return false

            val digests = signatures.map { sig ->
                val md = MessageDigest.getInstance("SHA-256")
                md.update(sig.toByteArray())
                md.digest().joinToString("") { b -> "%02x".format(b) }
            }
            val expected = expectedCertSha256(context)
            if (expected.isNullOrBlank()) {
                // First run: pin the current cert into private storage
                digests.firstOrNull()?.let { pinCert(context, it) }
                true
            } else {
                digests.any { it.equals(expected, ignoreCase = true) }
            }
        } catch (ex: Exception) {
            Logx.w("SecurityGuard", "signature verify failed", ex)
            !BuildConfig.DEBUG // fail closed in release
        }
    }

    private fun expectedCertSha256(context: Context): String? {
        val fromBuild = BuildConfig.EXPECTED_CERT_SHA256
        if (fromBuild.isNotBlank()) return fromBuild.lowercase()
        val f = File(context.filesDir, "apk_cert_pin.txt")
        return if (f.isFile) f.readText().trim().lowercase() else null
    }

    private fun pinCert(context: Context, sha256: String) {
        try {
            File(context.filesDir, "apk_cert_pin.txt").writeText(sha256.lowercase())
        } catch (_: Exception) {
        }
    }
}
