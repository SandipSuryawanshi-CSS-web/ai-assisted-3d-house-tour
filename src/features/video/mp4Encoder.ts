import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

/** H.264 MP4 encoding in the browser (WebCodecs + mp4-muxer). Chrome, Edge and Safari 16.4+. */
export class Mp4Encoder {
  private muxer: Muxer<ArrayBufferTarget>;
  private encoder: VideoEncoder;
  private failure: Error | null = null;
  private frame = 0;

  private constructor(width: number, height: number, private fps: number, codec: string, bitrate: number) {
    this.muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width, height, frameRate: fps }, fastStart: 'in-memory' });
    this.encoder = new VideoEncoder({
      output: (chunk, meta) => this.muxer.addVideoChunk(chunk, meta),
      error: (e) => { this.failure = e instanceof Error ? e : new Error(String(e)); },
    });
    this.encoder.configure({ codec, width, height, bitrate, framerate: fps, latencyMode: 'quality' });
  }

  static async create(width: number, height: number, fps: number): Promise<Mp4Encoder> {
    if (typeof VideoEncoder === 'undefined') {
      throw new Error('This browser cannot make videos. Please use a recent Chrome, Edge or Safari.');
    }
    const bitrate = width * height >= 1920 * 1080 ? 6_000_000 : 3_500_000;
    // High, Main, then Baseline profile (level 4.0 covers 1080p at 30 fps)
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f']) {
      try {
        const s = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: fps });
        if (s.supported) return new Mp4Encoder(width, height, fps, codec, bitrate);
      } catch {
        /* try the next profile */
      }
    }
    throw new Error('This browser cannot encode MP4 (H.264) video at this size. Try 720p, or use Chrome or Edge.');
  }

  /** Encode one frame from a canvas of exactly width x height. Waits when the encoder falls behind. */
  async add(source: HTMLCanvasElement | OffscreenCanvas) {
    if (this.failure) throw this.failure;
    const us = 1_000_000 / this.fps;
    const vf = new VideoFrame(source, { timestamp: Math.round(this.frame * us), duration: Math.round(us) });
    this.encoder.encode(vf, { keyFrame: this.frame % (this.fps * 2) === 0 });
    vf.close();
    this.frame++;
    while (this.encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
  }

  async finish(): Promise<Blob> {
    await this.encoder.flush();
    if (this.failure) throw this.failure;
    this.muxer.finalize();
    this.encoder.close();
    return new Blob([this.muxer.target.buffer], { type: 'video/mp4' });
  }

  abort() {
    try { this.encoder.close(); } catch { /* already closed */ }
  }
}
