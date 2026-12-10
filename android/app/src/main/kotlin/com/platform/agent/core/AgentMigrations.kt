package com.platform.agent.core

import android.content.Context

/**
 * E-14: post-update schema / prefs migrations between agent versions.
 */
object AgentMigrations {
    private const val PREFS = "agent_migrations"
    private const val KEY_VERSION = "schema_version"
    private const val CURRENT = 2

    fun run(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        var v = prefs.getInt(KEY_VERSION, 0)
        while (v < CURRENT) {
            when (v) {
                0 -> {
                    // v1: ensure queue file namespace exists
                    context.filesDir.mkdirs()
                    v = 1
                }
                1 -> {
                    // v2: migrate cert pin file name if legacy present
                    val legacy = context.getFileStreamPath("cert_pin.txt")
                    val target = context.getFileStreamPath("apk_cert_pin.txt")
                    if (legacy != null && legacy.exists() && (target == null || !target.exists())) {
                        legacy.copyTo(target, overwrite = false)
                        legacy.delete()
                    }
                    v = 2
                }
            }
            prefs.edit().putInt(KEY_VERSION, v).apply()
            Logx.d("AgentMigrations", "migrated to schema $v")
        }
    }
}
