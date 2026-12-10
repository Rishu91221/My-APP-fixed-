package com.platform.agent.crypto

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

object KeyDerivation {
    fun deriveKey(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int): ByteArray {
        require(length > 0) { "Derived key length must be positive" }
        val effectiveSalt = if (salt.isEmpty()) ByteArray(32) else salt
        val prk = extract(effectiveSalt, ikm)
        val okm = expand(prk, info, length)
        prk.fill(0)
        return okm
    }

    fun extract(salt: ByteArray, ikm: ByteArray): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(if (salt.isEmpty()) ByteArray(32) else salt, "HmacSHA256"))
        return mac.doFinal(ikm)
    }

    fun expand(prk: ByteArray, info: ByteArray, length: Int): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(prk, "HmacSHA256"))

        val output = ByteArray(length)
        var previousBlock = ByteArray(0)
        var written = 0
        var counter: Byte = 1

        while (written < length) {
            mac.reset()
            mac.update(previousBlock)
            mac.update(info)
            mac.update(counter)
            previousBlock = mac.doFinal()
            val copyLen = minOf(previousBlock.size, length - written)
            System.arraycopy(previousBlock, 0, output, written, copyLen)
            written += copyLen
            counter = (counter + 1).toByte()
        }
        return output
    }
}
