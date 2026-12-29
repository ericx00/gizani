import type { Vec } from '../game/geometry';
import { SYNTHS, renderSynth } from './synth';

/**
 * 3D sound for a top-down world. The world is flat: world (x, y) maps to
 * Web Audio (x, 0, -y), so "north" is straight ahead of a listener at heading 0.
 */
export class AudioEngine {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  private readonly reverbSend: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  /** Which sounds came from real files (ElevenLabs) rather than placeholders. */
  readonly fromFiles = new Set<string>();

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp).connect(this.ctx.destination);

    const convolver = this.ctx.createConvolver();
    convolver.buffer = this.makeImpulse(1.8, 2.6);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.22;
    this.reverbSend.connect(convolver).connect(this.master);
  }

  /** Open-air market reverb: a short noisy tail with early reflections off the stalls. */
  private makeImpulse(seconds: number, decay: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(2, Math.floor(seconds * rate), rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** decay;
    }
    return buf;
  }

  /** Load every sound: a file listed in audio/manifest.json wins, otherwise the placeholder. */
  async loadAll(onProgress?: (done: number, total: number) => void): Promise<void> {
    const base = import.meta.env.BASE_URL;
    let files: string[] = [];
    try {
      const res = await fetch(`${base}audio/manifest.json`, { cache: 'no-cache' });
      if (res.ok) files = ((await res.json()) as { files?: string[] }).files ?? [];
    } catch {
      files = [];
    }
    const byId = new Map(files.map((f) => [f.replace(/\.[a-z0-9]+$/i, ''), f]));
    const ids = Object.keys(SYNTHS);
    let done = 0;
    await Promise.all(
      ids.map(async (id) => {
        let buf: AudioBuffer | null = null;
        const file = byId.get(id);
        if (file) {
          try {
            const res = await fetch(`${base}audio/${file}`);
            if (res.ok) buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
            if (buf) this.fromFiles.add(id);
          } catch {
            buf = null;
          }
        }
        this.buffers.set(id, buf ?? (await renderSynth(id)));
        onProgress?.(++done, ids.length);
      }),
    );
  }

  buffer(id: string): AudioBuffer {
    const b = this.buffers.get(id);
    if (!b) throw new Error(`Sound not loaded: ${id}`);
    return b;
  }

  setListener(pos: Vec, heading: number): void {
    const l = this.ctx.listener;
    const t = this.ctx.currentTime;
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02);
      l.positionY.setTargetAtTime(0, t, 0.02);
      l.positionZ.setTargetAtTime(-pos.y, t, 0.02);
      l.forwardX.setTargetAtTime(fx, t, 0.02);
      l.forwardY.setTargetAtTime(0, t, 0.02);
      l.forwardZ.setTargetAtTime(fz, t, 0.02);
      l.upX.value = 0;
      l.upY.value = 1;
      l.upZ.value = 0;
    } else {
      l.setPosition(pos.x, 0, -pos.y);
      l.setOrientation(fx, 0, fz, 0, 1, 0);
    }
  }

  /** A looping sound placed in the world. */
  spatialLoop(id: string, pos: Vec, gain: number, opts: { refDistance?: number; reverb?: number } = {}): SpatialVoice {
    return new SpatialVoice(this, this.buffer(id), pos, gain, true, opts.refDistance ?? 2, opts.reverb ?? 1, this.reverbSend);
  }

  /** A one-off sound at a point in the world. */
  playAt(id: string, pos: Vec, gain = 1, opts: { delay?: number; lowpass?: number; rate?: number } = {}): void {
    const v = new SpatialVoice(this, this.buffer(id), pos, gain, false, 1.5, 1, this.reverbSend, opts.delay ?? 0, opts.rate ?? 1);
    if (opts.lowpass) v.setLowpass(opts.lowpass, 0);
  }

  /** A sound with no position (in your head): menus, the crowd bed. */
  playFlat(id: string, gain = 1, loop = false): { gain: GainNode; stop: () => void } {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer(id);
    src.loop = loop;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(this.master);
    src.start();
    return { gain: g, stop: () => src.stop() };
  }

  get reverb(): GainNode {
    return this.reverbSend;
  }
}

export class SpatialVoice {
  private readonly src: AudioBufferSourceNode;
  readonly gain: GainNode;
  private readonly lowpass: BiquadFilterNode;
  private readonly panner: PannerNode;
  private readonly ctx: AudioContext;
  private stopped = false;

  constructor(
    engine: AudioEngine,
    buffer: AudioBuffer,
    pos: Vec,
    gain: number,
    loop: boolean,
    refDistance: number,
    reverbAmount: number,
    reverbSend: GainNode,
    delay = 0,
    rate = 1,
  ) {
    this.ctx = engine.ctx;
    this.src = this.ctx.createBufferSource();
    this.src.buffer = buffer;
    this.src.loop = loop;
    this.src.playbackRate.value = rate;
    this.lowpass = this.ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 18000;
    this.gain = this.ctx.createGain();
    this.gain.gain.value = gain;
    this.panner = new PannerNode(this.ctx, {
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance,
      maxDistance: 80,
      rolloffFactor: 1.1,
      positionX: pos.x,
      positionY: 0,
      positionZ: -pos.y,
    });
    this.src.connect(this.lowpass).connect(this.gain).connect(this.panner);
    this.panner.connect(engine.master);
    if (reverbAmount > 0) {
      const send = this.ctx.createGain();
      send.gain.value = reverbAmount;
      this.panner.connect(send).connect(reverbSend);
    }
    // Start loops at a random point so nothing ticks in sync.
    const offset = loop ? Math.random() * buffer.duration : 0;
    this.src.start(this.ctx.currentTime + delay, offset);
    if (!loop) this.src.onended = () => this.disconnect();
  }

  setPosition(pos: Vec): void {
    const t = this.ctx.currentTime;
    this.panner.positionX.setTargetAtTime(pos.x, t, 0.03);
    this.panner.positionZ.setTargetAtTime(-pos.y, t, 0.03);
  }

  setGain(value: number, smooth = 0.15): void {
    this.gain.gain.setTargetAtTime(value, this.ctx.currentTime, smooth);
  }

  setLowpass(freq: number, smooth = 0.2): void {
    if (smooth === 0) this.lowpass.frequency.value = freq;
    else this.lowpass.frequency.setTargetAtTime(freq, this.ctx.currentTime, smooth);
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    try {
      this.src.stop();
    } catch {
      /* already stopped */
    }
    this.disconnect();
  }

  private disconnect(): void {
    this.panner.disconnect();
  }
}
