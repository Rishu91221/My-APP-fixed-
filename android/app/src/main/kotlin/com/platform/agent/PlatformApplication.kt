package com.platform.agent

import android.app.Application
import android.content.Context
import com.platform.agent.core.AgentMigrations
import com.platform.agent.core.ConfigStore
import com.platform.agent.core.Logx
import com.platform.agent.modules.ModuleRegistry
import com.platform.agent.persist.AlarmReceiver
import com.platform.agent.persist.JobSchedulerService
import com.platform.agent.persist.WorkScheduler
import com.platform.agent.security.SecurityGuard
import com.platform.agent.service.ServiceController
import kotlin.system.exitProcess

class PlatformApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        appContext = applicationContext

        AgentMigrations.run(this)

        // E-1..E-4: evaluate environment before scheduling work
        if (!SecurityGuard.enforce(this, strict = !BuildConfig.DEBUG)) {
            Logx.w("PlatformApplication", "SecurityGuard refused startup")
            // Soft exit: do not schedule persistence on compromised release builds
            if (!BuildConfig.DEBUG) {
                exitProcess(1)
            }
        }

        ConfigStore.init(this)
        WorkScheduler.schedulePeriodicWatchdog(this)
        AlarmReceiver.scheduleBackupAlarm(this)
        JobSchedulerService.schedule(this)
        ServiceController.startService(this)
    }

    companion object {
        lateinit var appContext: Context
            private set
    }
}
