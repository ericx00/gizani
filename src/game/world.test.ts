import { describe, expect, it } from 'vitest';
import { bearing, circleHitsRect, rayRect, relativeBearing, segmentHitsRect, wrapAngle } from './geometry';
import { LEVEL_1, type Level } from './level';
import { CLAPS_PER_LEVEL, World, cartPosition, lineBlocked, raycast, surfaceAt, type Input } from './world';

const idle: Input = { turn: 0, turnDelta: 0, walk: false, focus: false };
const walk: Input = { ...idle, walk: true };

function run(world: World, input: Input, seconds: number, dt = 1 / 60) {
  const events = [];
  for (let t = 0; t < seconds; t += dt) events.push(...world.update(dt, input));
  return events;
}

/** A small open level with no stalls, for movement tests. */
const open: Level = {
  ...LEVEL_1,
  stalls: [],
  checkpoints: [],
  cart: { from: { x: 100, y: 100 }, to: { x: 101, y: 100 }, period: 10 },
  start: { x: 5, y: 5 },
  sister: { x: 5, y: 30 },
};

describe('geometry', () => {
  it('wraps angles into (-pi, pi]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI / 2)).toBeCloseTo(-Math.PI / 2);
    expect(wrapAngle(2 * Math.PI + 0.1)).toBeCloseTo(0.1);
  });

  it('measures bearings clockwise from north', () => {
    expect(bearing({ x: 0, y: 0 }, { x: 0, y: 5 })).toBeCloseTo(0);
    expect(bearing({ x: 0, y: 0 }, { x: 5, y: 0 })).toBeCloseTo(Math.PI / 2);
    expect(relativeBearing({ x: 0, y: 0 }, Math.PI / 2, { x: 0, y: 5 })).toBeCloseTo(-Math.PI / 2);
  });

  it('casts rays and segments against rectangles', () => {
    const r = { x: 2, y: -1, w: 2, h: 2 };
    expect(rayRect({ x: 0, y: 0 }, { x: 1, y: 0 }, r)).toBeCloseTo(2);
    expect(rayRect({ x: 0, y: 0 }, { x: -1, y: 0 }, r)).toBe(Infinity);
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 5, y: 0 }, r)).toBe(true);
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 1, y: 0 }, r)).toBe(false);
    expect(circleHitsRect({ x: 1.8, y: 0 }, 0.3, r)).toBe(true);
    expect(circleHitsRect({ x: 1.6, y: 0 }, 0.3, r)).toBe(false);
  });
});

describe('level 1', () => {
  it('has a reachable route: every checkpoint and the sister are outside stalls', () => {
    const points = [LEVEL_1.start, ...LEVEL_1.checkpoints, LEVEL_1.sister];
    for (const p of points) {
      for (const s of LEVEL_1.stalls) expect(circleHitsRect(p, 0.5, s)).toBe(false);
    }
  });

  it('hides the sister behind stalls at the start, so her humming is muffled', () => {
    expect(lineBlocked(LEVEL_1, LEVEL_1.start, LEVEL_1.sister)).toBe(true);
  });

  it('knows the ground underfoot', () => {
    expect(surfaceAt(LEVEL_1, { x: 5, y: 3 })).toBe('tarmac');
    expect(surfaceAt(LEVEL_1, { x: 5, y: 25 })).toBe('cardboard');
    expect(surfaceAt(LEVEL_1, { x: 5, y: 15 })).toBe('mud');
  });

  it('rolls the cart back and forth along its lane', () => {
    const { from, to, period } = LEVEL_1.cart;
    expect(cartPosition(LEVEL_1, 0)).toEqual(from);
    expect(cartPosition(LEVEL_1, period / 2).x).toBeCloseTo(to.x);
    expect(cartPosition(LEVEL_1, period).x).toBeCloseTo(from.x);
  });
});

describe('world', () => {
  it('walks forward at walking speed and leaves footsteps', () => {
    const w = new World(open);
    const events = run(w, walk, 2);
    expect(w.pos.y).toBeGreaterThan(7.5);
    expect(w.pos.y).toBeLessThan(8.2);
    expect(events.filter((e) => e.type === 'footstep').length).toBe(4);
  });

  it('turns with keys and with drag', () => {
    const w = new World(open);
    w.update(1, { ...idle, turnDelta: Math.PI / 2 });
    expect(w.heading).toBeCloseTo(Math.PI / 2);
    run(w, { ...idle, turn: -1 }, 1);
    expect(w.heading).toBeLessThan(Math.PI / 2);
  });

  it('does not walk while listening closely', () => {
    const w = new World(open);
    run(w, { ...walk, focus: true }, 1);
    expect(w.pos).toEqual(open.start);
  });

  it('bumps into a stall instead of walking through it', () => {
    const w = new World(LEVEL_1); // starts facing the first row of stalls, 5 m away
    const events = run(w, walk, 6);
    expect(w.pos.y).toBeLessThan(8);
    expect(events.some((e) => e.type === 'bump')).toBe(true);
    expect(w.bumps).toBeGreaterThan(0);
  });

  it('is hit by the cart and sent back to the last checkpoint', () => {
    const w = new World(LEVEL_1);
    w.checkpointIndex = 1;
    w.pos = { ...LEVEL_1.cart.from };
    const events = w.update(1 / 60, idle);
    expect(events.map((e) => e.type)).toContain('hit');
    expect(w.pos).toEqual(LEVEL_1.checkpoints[0]);
    expect(w.hits).toBe(1);
  });

  it('reaches checkpoints in order and wins next to the sister', () => {
    const w = new World(LEVEL_1);
    w.pos = { ...LEVEL_1.checkpoints[0] };
    expect(w.update(0.01, idle).map((e) => e.type)).toContain('checkpoint');
    w.pos = { x: LEVEL_1.sister.x, y: LEVEL_1.sister.y - 1 };
    expect(w.update(0.01, idle).map((e) => e.type)).toContain('won');
    expect(w.status).toBe('won');
  });

  it('claps a limited number of times and hears echoes off nearby stalls', () => {
    const w = new World(LEVEL_1);
    const echoes = w.clap();
    expect(echoes).not.toBeNull();
    const ahead = echoes!.find((e) => Math.abs(e.relative) < 0.01);
    expect(ahead?.distance).toBeCloseTo(5, 1); // first row of stalls is 5 m north
    for (let i = 1; i < CLAPS_PER_LEVEL; i++) w.clap();
    expect(w.clap()).toBeNull();
  });

  it('raycasts to the market walls when nothing is closer', () => {
    const hit = raycast(open, { x: 5, y: 5 }, -Math.PI / 2, 15);
    expect(hit?.label).toBe('wall');
    expect(hit?.distance).toBeCloseTo(5);
  });

  it('records the path walked for the reveal', () => {
    const w = new World(open);
    run(w, walk, 3);
    expect(w.path.length).toBeGreaterThan(5);
    expect(w.distanceWalked).toBeCloseTo(4.2, 0);
  });
});
