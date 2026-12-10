package com.platform.agent.crypto

import org.junit.Assert.assertArrayEquals
import org.junit.Test

class RatchetTest {

    private val fixedRoot = ByteArray(32) { it.toByte() }
    private val aad = "platform-aad".toByteArray(Charsets.UTF_8)

    @Test
    fun roundTripAgainstFixedRootKey() {
        val sender = DoubleRatchet.initializeSession(fixedRoot)
        val receiver = DoubleRatchet.initializeServerSession(fixedRoot)

        val plaintext = "parity-check".toByteArray(Charsets.UTF_8)
        val envelope = sender.encrypt(plaintext, aad)
        val decrypted = receiver.decrypt(envelope, aad)

        assertArrayEquals(plaintext, decrypted)
    }
}
