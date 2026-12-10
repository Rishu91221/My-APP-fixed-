package com.platform.agent.modules

import java.io.ByteArrayOutputStream

/**
 * Minimal Ogg container writer for a single Opus stream (RFC 3533 framing, RFC 7845 Opus mapping).
 * One Opus packet per Ogg page keeps the framing simple and lets each page be sent as its own event.
 * Granule positions are in 48 kHz sample units, as Opus requires.
 */
class OggOpusWriter(private val channels: Int = 1, private val inputSampleRate: Int = 48000) {
    private val serial: Int = (System.nanoTime() and 0x7fffffff).toInt()
    private var sequence = 0
    private var granule = 0L

    /** OpusHead and OpusTags pages. Send these once, before any audio page. */
    fun headerPages(): ByteArray {
        val out = ByteArrayOutputStream()
        val head = ByteArrayOutputStream().apply {
            write("OpusHead".toByteArray(Charsets.US_ASCII))
            write(1)                       // version
            write(channels)                // channel count
            writeLe16(PRE_SKIP)            // pre-skip: libopus lookahead at 48 kHz, decoders discard it
            writeLe32(inputSampleRate)     // input sample rate (informational)
            writeLe16(0)                   // output gain
            write(0)                       // channel mapping family 0
        }.toByteArray()
        out.write(page(head, granulePos = 0L, headerType = BOS))

        val vendor = "platform-agent".toByteArray(Charsets.UTF_8)
        val tags = ByteArrayOutputStream().apply {
            write("OpusTags".toByteArray(Charsets.US_ASCII))
            writeLe32(vendor.size)
            write(vendor)
            writeLe32(0)                   // no user comments
        }.toByteArray()
        out.write(page(tags, granulePos = 0L, headerType = 0))
        return out.toByteArray()
    }

    /** One audio page for one Opus packet that covers [samplesPerPacket] at 48 kHz. */
    fun audioPage(opusPacket: ByteArray, samplesPerPacket: Int, endOfStream: Boolean = false): ByteArray {
        granule += samplesPerPacket
        return page(opusPacket, granulePos = granule, headerType = if (endOfStream) EOS else 0)
    }

    private fun page(packet: ByteArray, granulePos: Long, headerType: Int): ByteArray {
        // Lacing: full 255-byte segments, then the remainder (a 0 terminates a packet whose length is a multiple of 255).
        val segmentCount = packet.size / 255 + 1
        require(segmentCount <= 255) { "Opus packet too large for one Ogg page: ${packet.size} bytes" }
        val lacing = ByteArray(segmentCount) { i -> if (i < segmentCount - 1) 255.toByte() else (packet.size % 255).toByte() }

        val header = ByteArray(27 + segmentCount)
        "OggS".toByteArray(Charsets.US_ASCII).copyInto(header, 0)
        header[4] = 0                                   // stream structure version
        header[5] = headerType.toByte()
        for (i in 0 until 8) header[6 + i] = (granulePos ushr (8 * i)).toByte()
        for (i in 0 until 4) header[14 + i] = (serial ushr (8 * i)).toByte()
        val seq = sequence++
        for (i in 0 until 4) header[18 + i] = (seq ushr (8 * i)).toByte()
        // bytes 22..25 are the CRC, filled in below
        header[26] = segmentCount.toByte()
        lacing.copyInto(header, 27)

        val body = header + packet
        val crc = crc32Ogg(body)
        for (i in 0 until 4) body[22 + i] = (crc ushr (8 * i)).toByte()
        return body
    }

    private fun ByteArrayOutputStream.writeLe16(v: Int) {
        write(v and 0xff); write((v ushr 8) and 0xff)
    }

    private fun ByteArrayOutputStream.writeLe32(v: Int) {
        for (i in 0 until 4) write((v ushr (8 * i)) and 0xff)
    }

    companion object {
        private const val BOS = 0x02
        private const val EOS = 0x04

        /** libopus encoder lookahead at 48 kHz. The encoder delays output by this much, and decoders drop it. */
        const val PRE_SKIP = 312

        /**
         * Duration of an Opus packet in 48 kHz samples, read from its TOC byte (RFC 6716 section 3.1).
         * This keeps granule positions correct for 2.5, 5, 10, 20, 40 or 60 ms frames and for multi-frame packets.
         */
        fun samplesPerPacket(packet: ByteArray): Int {
            if (packet.isEmpty()) return 960
            val toc = packet[0].toInt() and 0xff
            val config = toc ushr 3
            val frameSamples = when {
                config < 12 -> intArrayOf(480, 960, 1920, 2880)[config % 4]   // SILK: 10, 20, 40, 60 ms
                config < 16 -> intArrayOf(480, 960)[config % 2]               // hybrid: 10, 20 ms
                else -> intArrayOf(120, 240, 480, 960)[config % 4]            // CELT: 2.5, 5, 10, 20 ms
            }
            val frames = when (toc and 0x03) {
                0 -> 1
                1, 2 -> 2
                else -> if (packet.size > 1) packet[1].toInt() and 0x3f else 1
            }
            return frames * frameSamples
        }

        // CRC-32 with polynomial 0x04C11DB7, no reflection, zero initial value and no final XOR (Ogg variant).
        private val CRC_TABLE = IntArray(256).also { table ->
            for (i in 0 until 256) {
                var r = i shl 24
                repeat(8) {
                    r = if (r and Int.MIN_VALUE != 0) (r shl 1) xor 0x04C11DB7 else r shl 1
                }
                table[i] = r
            }
        }

        fun crc32Ogg(data: ByteArray): Int {
            var crc = 0
            for (b in data) {
                crc = (crc shl 8) xor CRC_TABLE[((crc ushr 24) xor (b.toInt() and 0xff)) and 0xff]
            }
            return crc
        }
    }
}
