package com.platform.agent.cover

/**
 * Single-APK model: arcade + system monitor live under [com.platform.agent.ui].
 * Privileged agent APIs stay outside the UI layer; enrollment is only in Settings.
 */
object CoverBoundary {
    const val COVER_PACKAGE = "com.platform.agent"
}
