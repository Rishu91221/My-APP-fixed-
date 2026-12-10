package com.platform.agent.crypto

import java.security.SecureRandom

object SecureRandomSource {
    val instance: SecureRandom = SecureRandom.getInstanceStrong()

    fun nextBytes(size: Int): ByteArray {
        require(size >= 0) { "Byte count must be non-negative" }
        val buf = ByteArray(size)
        instance.nextBytes(buf)
        return buf
    }

    fun nextInt(bound: Int): Int {
        require(bound > 0) { "Bound must be positive" }
        return instance.nextInt(bound)
    }
}
