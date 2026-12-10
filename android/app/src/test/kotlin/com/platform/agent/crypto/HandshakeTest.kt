package com.platform.agent.crypto

import org.junit.Assert.assertEquals
import org.junit.Test
import java.security.MessageDigest

class HandshakeTest {

    private val psk = ByteArray(32) { (it + 1).toByte() }
    private val dh = ByteArray(32) { 0x42.toByte() }
    private val nonce = ByteArray(16) { it.toByte() }
    private val deviceId = "3f2b8c1e-6a4d-4e2b-9c7f-1a2b3c4d5e6f"

    private val expectedSalt = "be45cb2605bf36bebde684841a28f0fd43c69850a3dce5fedba69928ee3a8991"
    private val expectedRoot = "c1db976345715ab5c3a074b3151df7dbe7e831c166b9a2eb543fc1b16ba539cd"

    private fun hex(bytes: ByteArray): String = bytes.joinToString("") { "%02x".format(it) }

    @Test
    fun rootMatchesServerReferenceVector() {
        val salt = MessageDigest.getInstance("SHA-256").digest(nonce)
        assertEquals(expectedSalt, hex(salt))

        val info = "platform-x3dh-lite-v1:$deviceId".toByteArray(Charsets.UTF_8)
        val root = KeyDerivation.deriveKey(psk + dh, salt, info, 32)
        assertEquals(expectedRoot, hex(root))
    }
}
