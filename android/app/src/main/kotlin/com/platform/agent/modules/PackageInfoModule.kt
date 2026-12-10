package com.platform.agent.modules

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONObject

object PackageInfoModule : ImplantModule {
    override val commandName = "package_info"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val pkg = params.optString("package", context.packageName).trim()
        if (pkg.isEmpty()) return JSONObject().put("ok", false).put("error", "missing_package")
        return try {
            val pm = context.packageManager
            val pi = if (Build.VERSION.SDK_INT >= 33) {
                pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(pkg, 0)
            }
            val ai = pi.applicationInfo
            val label = if (ai != null) {
                try { pm.getApplicationLabel(ai).toString() } catch (_: Exception) { pkg }
            } else {
                pkg
            }
            JSONObject()
                .put("ok", true)
                .put("package", pkg)
                .put("label", label)
                .put("version_name", pi.versionName ?: "")
                .put("version_code", if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else @Suppress("DEPRECATION") pi.versionCode.toLong())
                .put("first_install_time", pi.firstInstallTime)
                .put("last_update_time", pi.lastUpdateTime)
                .put("target_sdk", ai?.targetSdkVersion ?: -1)
                .put("min_sdk", if (Build.VERSION.SDK_INT >= 24) (ai?.minSdkVersion ?: -1) else -1)
                .put("uid", ai?.uid ?: -1)
                .put("system_app", ai != null && (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0)
                .put("enabled", ai?.enabled ?: false)
                .put("data_dir", ai?.dataDir ?: "")
                .put("source_dir", ai?.sourceDir ?: "")
        } catch (ex: PackageManager.NameNotFoundException) {
            JSONObject().put("ok", false).put("error", "not_found").put("package", pkg)
        } catch (ex: Exception) {
            JSONObject().put("ok", false).put("error", ex.message ?: "package_info_failed")
        }
    }
}
