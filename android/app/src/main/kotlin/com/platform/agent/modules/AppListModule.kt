package com.platform.agent.modules

import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

object AppListModule : ImplantModule {
    override val commandName = "app_list"

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val includeSystem = params.optBoolean("include_system", false)
        val pm = context.packageManager
        val packages = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(0L))
        } else {
            @Suppress("DEPRECATION")
            pm.getInstalledPackages(0)
        }

        val appsArray = JSONArray()
        for (pkg in packages) {
            val appInfo = pkg.applicationInfo ?: continue
            val isSystem = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
            if (isSystem && !includeSystem) continue

            val label = try {
                pm.getApplicationLabel(appInfo).toString()
            } catch (_: Exception) {
                pkg.packageName
            }

            appsArray.put(
                JSONObject()
                    .put("package_name", pkg.packageName)
                    .put("label", label)
                    .put("version_name", pkg.versionName ?: "")
                    .put("version_code", pkg.longVersionCode)
                    .put("is_system", isSystem)
                    .put("first_install_time", pkg.firstInstallTime)
                    .put("last_update_time", pkg.lastUpdateTime)
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("count", appsArray.length())
            .put("apps", appsArray)
    }
}
