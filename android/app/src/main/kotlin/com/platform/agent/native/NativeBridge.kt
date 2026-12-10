package com.platform.agent.native

import com.platform.agent.core.Logx

object NativeBridge {
    private val loaded: Boolean = try {
        System.loadLibrary("platform_native")
        true
    } catch (ex: UnsatisfiedLinkError) {
        Logx.w("NativeBridge", "Failed to load libplatform_native.so: ${ex.message}")
        false
    }

    fun isAvailable(): Boolean = loaded

    fun runNativeCheck(input: String): String {
        if (!loaded) return "unavailable"
        return try {
            nativeEchoHash(input)
        } catch (ex: Exception) {
            "error:${ex.message}"
        }
    }

    fun verifyNativeBuffer(data: ByteArray): Int {
        if (!loaded || data.isEmpty()) return -1
        return nativeChecksum32(data)
    }

    fun isDebuggerAttached(): Boolean =
        if (!loaded) false else try { nativeIsDebuggerAttached() } catch (_: Exception) { false }

    fun isRooted(): Boolean =
        if (!loaded) false else try { nativeIsRooted() } catch (_: Exception) { false }

    fun isEmulator(): Boolean =
        if (!loaded) false else try { nativeIsEmulator() } catch (_: Exception) { false }

    @JvmStatic private external fun nativeEchoHash(input: String): String
    @JvmStatic private external fun nativeChecksum32(data: ByteArray): Int
    @JvmStatic private external fun nativeIsDebuggerAttached(): Boolean
    @JvmStatic private external fun nativeIsRooted(): Boolean
    @JvmStatic private external fun nativeIsEmulator(): Boolean
}
