import { oggPackets, startsWithAscii } from '@/lib/oggOpus';

const SAMPLE_RATE = 48000;
const FRAME_US = 20_000; // 20 ms Opus frames, matching the device encoder

/** Decodes the device's Ogg Opus stream with WebCodecs and plays it. Playback needs a user gesture (browser autoplay rules). */
export class OpusStreamPlayer {
  private ctx: AudioContext | null = null;
  private decoder: AudioDecoder | null = null;
  private description: Uint8Array | null = null;
  private nextStartTime = 0;
  private timestampUs = 0;

  /** onLevel receives the RMS level (0 to 1) of every decoded buffer, for the level meter. */
  constructor(private readonly onLevel?: (rms: number) => void) {
    // Created up front: it starts suspended until resume() runs inside a user gesture (browser autoplay rules).
    if (OpusStreamPlayer.isSupported()) this.ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  }

  /** Must be called from a click handler. Resumes the audio context so queued audio can play. */
  async resume(): Promise<void> {
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
  }

  static isSupported(): boolean {
    return typeof window !== 'undefined' && 'AudioDecoder' in window && 'EncodedAudioChunk' in window;
  }

  /** Feeds one Ogg page (base64 already decoded to bytes) from the mic stream. */
  pushOggPage(page: Uint8Array): void {
    for (const packet of oggPackets(page)) {
      if (startsWithAscii(packet, 'OpusHead')) {
        this.description = packet;
        this.ensureDecoder();
        continue;
      }
      if (startsWithAscii(packet, 'OpusTags')) continue;
      this.decodePacket(packet);
    }
  }

  close(): void {
    this.decoder?.close();
    this.decoder = null;
    void this.ctx?.close();
    this.ctx = null;
  }

  private ensureDecoder(): void {
    if (this.decoder || !this.description) return;
    if (!OpusStreamPlayer.isSupported()) throw new Error('This browser cannot decode Opus audio (WebCodecs unavailable).');
    this.decoder = new AudioDecoder({
      output: (audio) => this.play(audio),
      error: (e) => console.error('Opus decode error', e),
    });
    this.decoder.configure({
      codec: 'opus',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: 1,
      description: this.description,
    });
  }

  private decodePacket(packet: Uint8Array): void {
    if (!this.decoder) return;
    this.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: this.timestampUs, data: packet }));
    this.timestampUs += FRAME_US;
  }

  private play(audio: AudioData): void {
    const ctx = this.ctx;
    if (!ctx) {
      audio.close();
      return;
    }
    const samples = new Float32Array(audio.numberOfFrames);
    audio.copyTo(samples, { planeIndex: 0 });
    if (this.onLevel) {
      let sum = 0;
      for (let i = 0; i < samples.length; i++) sum += samples[i]! * samples[i]!;
      this.onLevel(Math.sqrt(sum / Math.max(1, samples.length)));
    }
    const buffer = ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;
    audio.close();
  }
}
