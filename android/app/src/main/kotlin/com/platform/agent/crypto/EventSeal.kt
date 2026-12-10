package com.platform.agent.crypto

import org.bouncycastle.crypto.params.X25519PublicKeyParameters
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// Seals one device event to the operator's pinned X25519 public key.
// Layout: ephemeral_pub(32) || nonce(12) || ciphertext+tag. Must match dashboard operatorSeal.ts.
object EventSeal {
    private val INFO = "c2-event-v1".toByteArray(Charsets.UTF_8)

    fun seal(channel: String, plaintext: ByteArray, operatorPub: ByteArray): ByteArray {
        require(operatorPub.size == 32) { "operator public key must be 32 bytes" }
        val (ephPriv, ephPub) = DoubleRatchet.generateX25519KeyPair()
        val ephPubBytes = ephPub.encoded
        val agreement = org.bouncycastle.crypto.agreement.X25519Agreement()
        agreement.init(ephPriv)
        val shared = ByteArray(agreement.agreementSize)
        agreement.calculateAgreement(X25519PublicKeyParameters(operatorPub, 0), shared, 0)
        val key = KeyDerivation.deriveKey(shared, ephPubBytes + operatorPub, INFO, 32)
        shared.fill(0)
        val nonce = ByteArray(12).also { SecureRandom().nextBytes(it) }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce))
        cipher.updateAAD(channel.toByteArray(Charsets.UTF_8))
        val ciphertext = cipher.doFinal(plaintext)
        key.fill(0)
        return ephPubBytes + nonce + ciphertext
    }
}
