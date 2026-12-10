package com.platform.agent.crypto

import com.platform.agent.core.CryptoLayer
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

object ArtifactCipher {
    fun sha256File(file: File): String {
        require(file.exists() && file.isFile) { "Invalid artifact file: ${file.absolutePath}" }
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buffer = ByteArray(32 * 1024)
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        return CryptoLayer.hexEncode(digest.digest())
    }

    fun verifyFileHash(file: File, expectedHexSha256: String): Boolean {
        if (!file.exists() || !file.isFile) return false
        val actual = sha256File(file).lowercase().toByteArray(Charsets.UTF_8)
        val expected = expectedHexSha256.trim().lowercase().toByteArray(Charsets.UTF_8)
        return CryptoLayer.constantTimeEquals(actual, expected)
    }
}
