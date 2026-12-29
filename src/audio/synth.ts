// Placeholder sounds made in code, so the game is fully playable before the
// ElevenLabs files exist. Each one is rendered once into an AudioBuffer.
// Any file listed in public/audio/manifest.json replaces the matching sound.

const RATE = 44100;

type Render = (ctx: OfflineAudioContext, rand: () => number) => void;

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noiseBuffer(ctx: BaseAudioContext, seconds: number, rand: () => number, brown = false): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate), ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const white = rand() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = white;
  }
  return buf;
}

function noise(ctx: OfflineAudioContext, rand: () => number, seconds: number, brown = false): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, seconds, rand, brown);
  return src;
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function env(ctx: BaseAudioContext, at: number, attack: number, peak: number, decay: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  return g;
}

/** A voice-like tone: sawtooth through two vowel formants, with vibrato. */
function voice(ctx: OfflineAudioContext, out: AudioNode, at: number, dur: number, freq: number, gain: number, vowel: 'oo' | 'ah' | 'mm' = 'mm') {
  const formants = { oo: [300, 870], ah: [730, 1090], mm: [280, 1300] }[vowel];
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(freq, at);
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.2;
  const vibGain = ctx.createGain();
  vibGain.gain.value = freq * 0.012;
  vib.connect(vibGain).connect(osc.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.08);
  g.gain.setValueAtTime(gain, at + dur - 0.1);
  g.gain.linearRampToValueAtTime(0, at + dur);
  for (const f of formants) {
    const bp = filter(ctx, 'bandpass', f, 6);
    osc.connect(bp).connect(g);
  }
  g.connect(out);
  osc.start(at);
  vib.start(at);
  osc.stop(at + dur + 0.05);
  vib.stop(at + dur + 0.05);
}

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

export const SYNTHS: Record<string, { seconds: number; channels?: number; render: Render }> = {
  /** Your sister humming the lullaby your mother sang. Loops. */
  hum: {
    seconds: 9,
    render(ctx) {
      // A gentle pentatonic phrase (original melody).
      const notes: Array<[number, number]> = [
        [69, 0.6], [72, 0.6], [74, 0.9], [72, 0.3], [69, 0.6], [67, 1.2],
        [64, 0.6], [67, 0.6], [69, 1.5],
      ];
      let t = 0.2;
      for (const [n, d] of notes) {
        voice(ctx, ctx.destination, t, d, midi(n), 0.35, 'mm');
        t += d;
      }
    },
  },
  /** Market crowd murmur, stereo, non-positional bed. Loops. */
  crowd: {
    seconds: 8,
    channels: 2,
    render(ctx, rand) {
      const merger = ctx.createChannelMerger(2);
      merger.connect(ctx.destination);
      for (let ch = 0; ch < 2; ch++) {
        const bed = noise(ctx, rand, 8, true);
        const lp = filter(ctx, 'lowpass', 500);
        const g = ctx.createGain();
        g.gain.value = 0.25;
        bed.connect(lp).connect(g).connect(merger, 0, ch);
        bed.start(0);
        // Distant talking: short muffled vowels at random times.
        const bus = ctx.createGain();
        bus.gain.value = 0.5;
        const muffle = filter(ctx, 'lowpass', 900);
        bus.connect(muffle).connect(merger, 0, ch);
        for (let i = 0; i < 40; i++) {
          const at = rand() * 7.6;
          const vowel = (['oo', 'ah', 'mm'] as const)[Math.floor(rand() * 3)];
          voice(ctx, bus, at, 0.15 + rand() * 0.35, 110 + rand() * 160, 0.08 + rand() * 0.08, vowel);
        }
      }
    },
  },
  radio: {
    seconds: 6,
    render(ctx, rand) {
      const out = ctx.createGain();
      out.gain.value = 0.6;
      const bp = filter(ctx, 'bandpass', 1600, 1.2);
      out.connect(bp).connect(ctx.destination);
      // Benga-style guitar line through a tiny speaker.
      const riff = [76, 79, 81, 79, 76, 74, 76, 72];
      for (let bar = 0; bar < 3; bar++) {
        riff.forEach((n, i) => {
          const at = bar * 2 + i * 0.25;
          const o = ctx.createOscillator();
          o.type = 'square';
          o.frequency.value = midi(n);
          const e = env(ctx, at, 0.005, 0.25, 0.22);
          o.connect(e).connect(out);
          o.start(at);
          o.stop(at + 0.3);
        });
      }
      const hiss = noise(ctx, rand, 6);
      const hg = ctx.createGain();
      hg.gain.value = 0.05;
      hiss.connect(hg).connect(bp);
      hiss.start(0);
    },
  },
  sizzle: {
    seconds: 4,
    render(ctx, rand) {
      const n = noise(ctx, rand, 4);
      const hp = filter(ctx, 'highpass', 3000);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.15, 0);
      for (let t = 0; t < 4; t += 0.03) g.gain.setValueAtTime(0.08 + rand() * 0.25, t);
      n.connect(hp).connect(g).connect(ctx.destination);
      n.start(0);
    },
  },
  generator: {
    seconds: 2,
    render(ctx) {
      const lp = filter(ctx, 'lowpass', 700);
      lp.connect(ctx.destination);
      for (const [f, a] of [[50, 0.3], [100, 0.2], [150, 0.12], [300, 0.05]] as const) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = a;
        o.connect(g).connect(lp);
        o.start(0);
      }
    },
  },
  bell: {
    seconds: 3,
    render(ctx) {
      for (const at of [0, 0.35]) {
        for (const [f, a] of [[1250, 0.3], [2900, 0.12], [4100, 0.06]] as const) {
          const o = ctx.createOscillator();
          o.frequency.value = f;
          const e = env(ctx, at, 0.002, a, 0.9);
          o.connect(e).connect(ctx.destination);
          o.start(at);
          o.stop(at + 1);
        }
      }
    },
  },
  /** Mama mboga calling out (placeholder for a voice line). */
  callout: {
    seconds: 5,
    render(ctx) {
      voice(ctx, ctx.destination, 0.2, 0.45, 330, 0.5, 'ah');
      voice(ctx, ctx.destination, 0.7, 0.7, 392, 0.5, 'oo');
    },
  },
  cart: {
    seconds: 2,
    render(ctx, rand) {
      for (let t = 0; t < 2; t += 1 / 12) {
        const click = noise(ctx, rand, 0.03);
        const bp = filter(ctx, 'bandpass', 700 + rand() * 600, 3);
        const e = env(ctx, t, 0.001, 0.5 + rand() * 0.3, 0.04);
        click.connect(bp).connect(e).connect(ctx.destination);
        click.start(t);
      }
      const squeak = ctx.createOscillator();
      squeak.frequency.setValueAtTime(2200, 0);
      squeak.frequency.linearRampToValueAtTime(2600, 1);
      squeak.frequency.linearRampToValueAtTime(2200, 2);
      const sg = ctx.createGain();
      sg.gain.value = 0.03;
      squeak.connect(sg).connect(ctx.destination);
      squeak.start(0);
    },
  },
  matatu: {
    seconds: 4,
    render(ctx, rand) {
      const lp = filter(ctx, 'lowpass', 900);
      lp.connect(ctx.destination);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = 62;
      const g = ctx.createGain();
      g.gain.value = 0.5;
      o.connect(g).connect(lp);
      o.start(0);
      // Loud music thumping from inside.
      for (let t = 0; t < 4; t += 0.5) {
        const k = ctx.createOscillator();
        k.frequency.setValueAtTime(120, t);
        k.frequency.exponentialRampToValueAtTime(45, t + 0.15);
        const e = env(ctx, t, 0.002, 0.8, 0.2);
        k.connect(e).connect(ctx.destination);
        k.start(t);
        k.stop(t + 0.3);
      }
      // A horn blast.
      for (const f of [415, 523]) {
        const h = ctx.createOscillator();
        h.type = 'square';
        h.frequency.value = f;
        const e = env(ctx, 2.2 + rand() * 0.1, 0.01, 0.12, 0.5);
        h.connect(e).connect(lp);
        h.start(2.2);
        h.stop(3);
      }
    },
  },
  clap: {
    seconds: 0.25,
    render(ctx, rand) {
      const n = noise(ctx, rand, 0.25);
      const bp = filter(ctx, 'bandpass', 1800, 0.8);
      const e = env(ctx, 0, 0.001, 1, 0.09);
      n.connect(bp).connect(e).connect(ctx.destination);
      n.start(0);
    },
  },
  bump: {
    seconds: 0.6,
    render(ctx, rand) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(140, 0);
      o.frequency.exponentialRampToValueAtTime(60, 0.2);
      const e = env(ctx, 0, 0.002, 0.9, 0.3);
      o.connect(e).connect(ctx.destination);
      o.start(0);
      const n = noise(ctx, rand, 0.2);
      const bp = filter(ctx, 'bandpass', 600, 2);
      const e2 = env(ctx, 0, 0.001, 0.6, 0.12);
      n.connect(bp).connect(e2).connect(ctx.destination);
      n.start(0);
    },
  },
  crash: {
    seconds: 1.5,
    render(ctx, rand) {
      const n = noise(ctx, rand, 1.5);
      const lp = filter(ctx, 'lowpass', 2500);
      const e = env(ctx, 0, 0.002, 1, 1.1);
      n.connect(lp).connect(e).connect(ctx.destination);
      n.start(0);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(90, 0);
      o.frequency.exponentialRampToValueAtTime(35, 0.6);
      const e2 = env(ctx, 0, 0.002, 1, 0.7);
      o.connect(e2).connect(ctx.destination);
      o.start(0);
    },
  },
  chime: {
    seconds: 2,
    render(ctx) {
      [72, 76, 79].forEach((n, i) => {
        const o = ctx.createOscillator();
        o.frequency.value = midi(n);
        const e = env(ctx, i * 0.12, 0.005, 0.25, 1.2);
        o.connect(e).connect(ctx.destination);
        o.start(i * 0.12);
        o.stop(i * 0.12 + 1.4);
      });
    },
  },
  /** Tutorial drum: one djembe-like hit per second. Loops. */
  drum: {
    seconds: 1,
    render(ctx, rand) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(190, 0);
      o.frequency.exponentialRampToValueAtTime(80, 0.18);
      const e = env(ctx, 0, 0.002, 1, 0.35);
      o.connect(e).connect(ctx.destination);
      o.start(0);
      const n = noise(ctx, rand, 0.1);
      const hp = filter(ctx, 'highpass', 2000);
      const e2 = env(ctx, 0, 0.001, 0.4, 0.05);
      n.connect(hp).connect(e2).connect(ctx.destination);
      n.start(0);
    },
  },
  /** The power cuts: everything electric winds down, the crowd groans. */
  powercut: {
    seconds: 3,
    render(ctx, rand) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(100, 0);
      o.frequency.exponentialRampToValueAtTime(20, 1.5);
      const e = env(ctx, 0, 0.01, 0.4, 1.5);
      const lp = filter(ctx, 'lowpass', 600);
      o.connect(lp).connect(e).connect(ctx.destination);
      o.start(0);
      for (let i = 0; i < 12; i++) {
        const at = 0.4 + rand() * 0.5;
        voice(ctx, ctx.destination, at, 0.9, 150 + rand() * 120, 0.06, 'ah');
      }
    },
  },
};

for (const s of ['tarmac', 'mud', 'cardboard'] as const) {
  for (let v = 0; v < 3; v++) {
    SYNTHS[`step-${s}-${v}`] = {
      seconds: 0.3,
      render(ctx, rand) {
        const n = noise(ctx, rand, 0.3);
        const f =
          s === 'tarmac' ? filter(ctx, 'bandpass', 2200 + v * 300, 1.5)
          : s === 'mud' ? filter(ctx, 'lowpass', 350 + v * 60, 2)
          : filter(ctx, 'bandpass', 900 + v * 120, 2.5);
        const e = env(ctx, 0, 0.004, s === 'mud' ? 0.9 : 0.6, s === 'mud' ? 0.18 : 0.08);
        n.connect(f).connect(e).connect(ctx.destination);
        n.start(0);
        if (s === 'mud') {
          // The squelch as the foot lifts.
          const n2 = noise(ctx, rand, 0.2);
          const f2 = filter(ctx, 'bandpass', 1400, 4);
          const e2 = env(ctx, 0.12, 0.01, 0.25, 0.06);
          n2.connect(f2).connect(e2).connect(ctx.destination);
          n2.start(0.12);
        }
      },
    };
  }
}

export async function renderSynth(id: string, seed = 1): Promise<AudioBuffer> {
  const spec = SYNTHS[id];
  if (!spec) throw new Error(`No sound named ${id}`);
  const ctx = new OfflineAudioContext(spec.channels ?? 1, Math.ceil(spec.seconds * RATE), RATE);
  spec.render(ctx, rng(seed + id.length * 97));
  return ctx.startRendering();
}
