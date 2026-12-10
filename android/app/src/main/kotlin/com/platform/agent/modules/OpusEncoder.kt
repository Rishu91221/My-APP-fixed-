package com.platform.agent.modules

import android.media.MediaCodec
import android.media.MediaFormat

/**
 * Encodes 16-bit mono PCM at 48 kHz to raw Opus packets with the platform MediaCodec encoder.
 * Packets are delivered through [onPacket]; the caller wraps them in Ogg pages.
 * Throws if the device has no audio/opus encoder, so the caller can report that instead of streaming raw PCM.
 */
class OpusEncoder(private val sampleRate: Int = 48000, bitRate: Int = 24000) : AutoCloseable {
    private val codec: MediaCodec = MediaCodec.createEncoderByType(MIME)
    private val info = MediaCodec.BufferInfo()

    init {
        val format = MediaFormat.createAudioFormat(MIME, sampleRate, 1).apply {
            setInteger(MediaFormat.KEY_BIT_RATE, bitRate)
            setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 4096)
        }
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
        codec.start()
    }

    private var inputSamples = 0L

    /** Feeds PCM bytes and emits every packet the encoder has ready. */
    fun encode(pcm: ByteArray, length: Int, onPacket: (ByteArray) -> Unit) {
        var offset = 0
        while (offset < length) {
            val inIndex = codec.dequeueInputBuffer(TIMEOUT_US)
            if (inIndex < 0) {
                drain(onPacket)
                continue
            }
            val buf = codec.getInputBuffer(inIndex) ?: continue
            buf.clear()
            val n = minOf(buf.capacity(), length - offset)
            buf.put(pcm, offset, n)
            val pts = inputSamples * 1_000_000L / sampleRate
            codec.queueInputBuffer(inIndex, 0, n, pts, 0)
            inputSamples += n / 2
            offset += n
        }
        drain(onPacket)
    }

    /** Delivers packets the encoder has ready without blocking long. */
    private fun drain(onPacket: (ByteArray) -> Unit) {
        while (true) {
            val outIndex = codec.dequeueOutputBuffer(info, 0)
            if (outIndex < 0) return
            val out = codec.getOutputBuffer(outIndex)
            // The codec-config buffer holds the encoder's own OpusHead; we write our own header instead.
            if (out != null && info.size > 0 && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                val packet = ByteArray(info.size)
                out.position(info.offset)
                out.get(packet, 0, info.size)
                onPacket(packet)
            }
            codec.releaseOutputBuffer(outIndex, false)
        }
    }

    override fun close() {
        try {
            codec.stop()
        } catch (_: Exception) {
        }
        codec.release()
    }

    companion object {
        const val MIME = "audio/opus"
        private const val TIMEOUT_US = 10_000L
    }
}
