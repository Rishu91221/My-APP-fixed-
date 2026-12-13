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

        val packages = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getInstalledPackages(0)
            }
        } catch (ex: Exception) {
            return JSONObject()
                .put("ok", false)
                .put("error", ex.message ?: "get_installed_packages_failed")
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

            val flags = appInfo.flags
            appsArray.put(
                JSONObject()
                    .put("package_name", pkg.packageName)
                    .put("label", label)
                    .put("version_name", pkg.versionName ?: "")
                    .put("version_code", pkg.longVersionCode)
                    .put("is_system", isSystem)
                    .put("is_debuggable", (flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0)
                    .put("first_install_time", pkg.firstInstallTime)
                    .put("last_update_time", pkg.lastUpdateTime)
                    .put("uid", appInfo.uid)
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("count", appsArray.length())
            .put("apps", appsArray)
            .put("visibility_limited", isPackageVisibilityLimited(context))
    }

    /**
     * Diagnostic — returns true when the OS appears to be filtering the list
     * (i.e. only our own package and one or two stubs are visible).
     * If this is true, the manifest is missing <queries> / QUERY_ALL_PACKAGES,
     * or the changes haven't been applied after reinstall.
     */
    private fun isPackageVisibilityLimited(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false
        val pm = context.packageManager
        val names = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.getInstalledPackages(0)
            }
        } catch (_: Exception) { return true }
        val otherCount = names.count { it.packageName != context.packageName }
        return otherCount <= 2
    }
}
