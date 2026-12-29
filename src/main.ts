import './style.css';
import { AudioEngine, type SpatialVoice } from './audio/engine';
import { dist, forward, relativeBearing, wrapAngle, type Vec } from './game/geometry';
import { LEVEL_1 } from './game/level';
import { World, lineBlocked, type GameEvent } from './game/world';
import { Controls } from './input';
import { drawMap } from './ui/map';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const ui = {
  title: $('title'),
  begin: $<HTMLButtonElement>('begin'),
  skip: $<HTMLButtonElement>('skip'),
  loading: $('loading'),
  stage: $('stage'),
  map: $<HTMLCanvasElement>('map'),
  captions: $('captions'),
  announce: $('announce'),
  pause: $('pause'),
  resume: $<HTMLButtonElement>('resume'),
  restartBtn: $<HTMLButtonElement>('restart'),
  subtitlesToggle: $<HTMLInputElement>('subtitles'),
  end: $('end'),
  stats: $('stats'),
  again: $<HTMLButtonElement>('again'),
};

const params = new URLSearchParams(location.search);
let spectator = params.get('spectator') === '1';
let subtitles = params.get('subtitles') === '1';
ui.subtitlesToggle.checked = subtitles;

let captionTimer = 0;
/** Speak to screen readers and, if subtitles are on, show a caption. */
function say(text: string, seconds = 4) {
  ui.announce.textContent = text;
  if (subtitles) {
    ui.captions.textContent = text;
    ui.captions.hidden = false;
    window.clearTimeout(captionTimer);
    captionTimer = window.setTimeout(() => (ui.captions.hidden = true), seconds * 1000);
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

let engine: AudioEngine | null = null;
const controls = new Controls(ui.stage);

type Phase = 'title' | 'tutorial' | 'intro' | 'playing' | 'paused' | 'reveal';
let phase: Phase = 'title';

// ---------- Headphone check: turn to face a drum three times ----------

async function headphoneCheck(eng: AudioEngine): Promise<void> {
  phase = 'tutorial';
  const prompts: Array<[number, string]> = [
    [-Math.PI / 2, 'A drum on your left.'],
    [Math.PI / 2, 'Now on your right.'],
    [Math.PI, 'Now behind you.'],
  ];
  let heading = 0;
  const me: Vec = { x: 0, y: 0 };
  say('Headphone check. Turn until the drum is straight ahead, then step forward. Use the arrow keys, or drag across the screen.', 7);
  await wait(1500);
  for (const [angle, line] of prompts) {
    const f = forward(angle);
    const drum = eng.spatialLoop('drum', { x: f.x * 4, y: f.y * 4 }, 0.9, { reverb: 0.3 });
    say(line);
    await new Promise<void>((done) => {
      let last = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const input = controls.read();
        heading = wrapAngle(heading + input.turn * Math.PI * 0.6 * dt + input.turnDelta);
        eng.setListener(me, heading);
        const facing = Math.abs(relativeBearing(me, heading, { x: f.x * 4, y: f.y * 4 })) < 0.3;
        if (facing && input.walk) return done();
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    drum.stop();
    eng.playFlat('chime', 0.5);
    await wait(900);
  }
  say('Good. Your headphones are the right way round.', 3);
  await wait(2200);
}

// ---------- The level ----------

interface Voices {
  sister: SpatialVoice;
  cart: SpatialVoice;
  matatu: SpatialVoice;
  spots: Array<{ voice: SpatialVoice; pos: Vec; gain: number }>;
  crowd: { gain: GainNode; stop: () => void };
}

let world!: World;
let voices: Voices | null = null;
let clock = 0;
let revealStart = 0;

function stopVoices() {
  if (!voices) return;
  voices.sister.stop();
  voices.cart.stop();
  voices.matatu.stop();
  voices.spots.forEach((s) => s.voice.stop());
  voices.crowd.stop();
  voices = null;
}

async function startLevel(eng: AudioEngine) {
  stopVoices();
  world = new World(LEVEL_1);
  phase = 'intro';
  document.body.classList.add('playing');
  eng.setListener(world.pos, world.heading);

  const crowd = eng.playFlat('crowd', 0.0, true);
  crowd.gain.gain.setTargetAtTime(0.55, eng.ctx.currentTime, 0.8);
  const spots = LEVEL_1.spots.map((s) => ({ voice: eng.spatialLoop(s.sound, s.pos, s.gain), pos: s.pos, gain: s.gain }));
  const cart = eng.spatialLoop('cart', world.cart, 0.7, { refDistance: 1.5 });
  const matatu = eng.spatialLoop('matatu', world.matatu, 0.9, { refDistance: 4 });
  // Your sister starts right beside you, holding your hand.
  const beside = { x: world.pos.x + 0.6, y: world.pos.y + 0.2 };
  const sister = eng.spatialLoop('hum', beside, 0.8, { refDistance: 2.5 });
  voices = { sister, cart, matatu, spots, crowd };

  say('Night market. Your little sister is humming beside you, holding your hand.', 5);
  await wait(4500);
  if (!voices) return;
  eng.playFlat('powercut', 0.9);
  say('The power goes out. Her hand slips out of yours.', 4);
  // Her humming drifts away into the dark, to where she ends up.
  const from = beside;
  const to = LEVEL_1.sister;
  const t0 = performance.now();
  await new Promise<void>((done) => {
    const drift = (now: number) => {
      const k = Math.min(1, (now - t0) / 4500);
      const e = k * k * (3 - 2 * k);
      voices?.sister.setPosition({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e });
      if (k < 1) requestAnimationFrame(drift);
      else done();
    };
    requestAnimationFrame(drift);
  });
  say('Find her. Follow her humming.', 3);
  phase = 'playing';
}

function handle(eng: AudioEngine, e: GameEvent) {
  switch (e.type) {
    case 'footstep': {
      const v = Math.floor(Math.random() * 3);
      const ahead = forward(world.heading);
      eng.playAt(`step-${e.surface}-${v}`, { x: e.pos.x + ahead.x * 0.3, y: e.pos.y + ahead.y * 0.3 }, 0.55);
      break;
    }
    case 'bump':
      eng.playAt('bump', e.at, 0.9);
      say(`You bump into ${e.label === 'wall' ? 'a wall' : `the ${e.label} stall`}.`, 2);
      break;
    case 'checkpoint':
      eng.playFlat('chime', 0.25);
      say('Her humming is getting clearer.', 2.5);
      break;
    case 'hit':
      eng.playAt('crash', e.at, 1);
      say('The handcart knocks you down. You get up where you last felt sure.', 4);
      break;
    case 'respawn':
      eng.setListener(e.pos, world.heading);
      break;
    case 'won':
      void reveal(eng);
      break;
  }
}

function clap(eng: AudioEngine) {
  if (phase !== 'playing') return;
  const echoes = world.clap();
  if (!echoes) {
    say('Your hands are sore. No claps left.', 2);
    return;
  }
  eng.playAt('clap', world.pos, 1);
  for (const echo of echoes) {
    // Sound goes there and back. Slowed down a little so the brain can place it.
    const delay = (echo.distance * 2) / 343 * 2.2 + 0.03;
    const loud = Math.max(0.08, 0.9 - echo.distance / 16);
    eng.playAt('clap', echo.point, loud, { delay, lowpass: 5000 - echo.distance * 220, rate: 0.92 });
  }
  say(`Clap. ${world.clapsLeft} left.`, 1.5);
}

function updateMix(eng: AudioEngine, input: { focus: boolean }) {
  if (!voices) return;
  const v = voices;
  v.cart.setPosition(world.cart);
  v.matatu.setPosition(world.matatu);

  const focus = input.focus;
  // Listening closely quietens the market and brings her forward.
  v.crowd.gain.gain.setTargetAtTime(focus ? 0.12 : 0.55, eng.ctx.currentTime, 0.25);
  for (const s of v.spots) {
    s.voice.setGain(focus ? s.gain * 0.25 : s.gain);
    s.voice.setLowpass(lineBlocked(world.level, world.pos, s.pos) ? 1400 : 16000);
  }

  // Her humming is muffled behind stalls and brightens when you face her.
  const blocked = lineBlocked(world.level, world.pos, world.level.sister);
  const facing = Math.max(0, 1 - Math.abs(world.sisterBearing) / 0.6);
  v.sister.setLowpass(blocked ? 900 + facing * 600 : 6000 + facing * 10000);
  v.sister.setGain((0.8 + facing * 0.35) * (focus ? 1.5 : 1));
  v.matatu.setGain(focus ? 0.3 : 0.9);
}

async function reveal(eng: AudioEngine) {
  phase = 'reveal';
  if (voices) {
    voices.sister.setPosition(world.pos);
    voices.sister.setGain(1.2, 0.4);
    voices.sister.setLowpass(18000);
  }
  eng.playFlat('chime', 0.4);
  say('She takes your hand.', 3);
  await wait(2500);
  say('The lights come back on.', 3);
  document.body.classList.add('revealed');
  revealStart = performance.now();
  await wait(7500);
  voices?.crowd.gain.gain.setTargetAtTime(0.2, eng.ctx.currentTime, 1);
  const mins = Math.floor(world.time / 60);
  const secs = Math.floor(world.time % 60).toString().padStart(2, '0');
  const summary =
    `You found her in ${mins}:${secs}. You walked ${Math.round(world.distanceWalked)} metres ` +
    `in the dark, bumped into stalls ${world.bumps} times, used ${5 - world.clapsLeft} claps` +
    (world.hits ? ` and were knocked down ${world.hits} time${world.hits > 1 ? 's' : ''}.` : '.');
  ui.stats.textContent = summary;
  ui.end.hidden = false;
  ui.again.focus();
  say(summary, 8);
}

// ---------- Main loop ----------

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  clock += dt;
  if (engine && (phase === 'playing' || phase === 'intro')) {
    const input = controls.read();
    if (phase === 'playing') {
      for (const e of world.update(dt, input)) handle(engine, e);
    } else {
      world.update(dt, { turn: 0, turnDelta: 0, walk: false, focus: false });
    }
    engine.setListener(world.pos, world.heading);
    updateMix(engine, input);
  }
  if (world && (spectator || phase === 'reveal')) {
    const r = phase === 'reveal' ? (now - revealStart) / 1000 : 0;
    drawMap(ui.map, world, {
      live: phase !== 'reveal',
      clock,
      lights: phase === 'reveal' ? r / 1.5 : 0.35,
      pathProgress: phase === 'reveal' ? Math.max(0, (r - 1) / 5.5) : 1,
    });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- Wiring ----------

async function begin(withCheck: boolean) {
  ui.title.hidden = true;
  ui.loading.hidden = false;
  ui.stage.focus();
  if (!engine) {
    engine = new AudioEngine();
    await engine.ctx.resume();
    await engine.loadAll((done, total) => (ui.loading.textContent = `Loading sounds ${done} of ${total}`));
  }
  ui.loading.hidden = true;
  document.body.classList.toggle('spectator', spectator);
  if (withCheck) await headphoneCheck(engine);
  say('Close your eyes.', 2.5);
  await wait(2500);
  await startLevel(engine);
}

ui.begin.addEventListener('click', () => void begin(true));
ui.skip.addEventListener('click', () => void begin(false));
ui.subtitlesToggle.addEventListener('change', () => (subtitles = ui.subtitlesToggle.checked));

controls.onClap = () => engine && clap(engine);
controls.onKey = (k) => {
  if (k === 'escape' && engine) {
    if (phase === 'playing') {
      phase = 'paused';
      void engine.ctx.suspend();
      ui.pause.hidden = false;
      ui.resume.focus();
    } else if (phase === 'paused') resume();
  }
  if (k === 'm') {
    spectator = !spectator;
    document.body.classList.toggle('spectator', spectator);
  }
  if (k === 's') {
    subtitles = !subtitles;
    ui.subtitlesToggle.checked = subtitles;
    say(subtitles ? 'Subtitles on.' : 'Subtitles off.', 1.5);
  }
};

function resume() {
  if (!engine) return;
  ui.pause.hidden = true;
  void engine.ctx.resume();
  phase = 'playing';
  ui.stage.focus();
}

ui.resume.addEventListener('click', resume);
ui.restartBtn.addEventListener('click', () => {
  ui.pause.hidden = true;
  if (engine) {
    void engine.ctx.resume();
    void startLevel(engine);
  }
});
ui.again.addEventListener('click', () => {
  ui.end.hidden = true;
  document.body.classList.remove('revealed');
  if (engine) void startLevel(engine);
});

// Exposed for automated checks and recording tools.
Object.assign(window, { __gizani: { get world() { return world; }, get phase() { return phase; }, dist } });
