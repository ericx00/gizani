import type { Rect, Vec } from './geometry';

export type Surface = 'tarmac' | 'mud' | 'cardboard';

export interface Stall extends Rect {
  label: string;
}

/** A looping sound that lives at one place in the market. */
export interface SoundSpot {
  id: string;
  sound: string;
  label: string;
  pos: Vec;
  gain: number;
}

export interface Level {
  name: string;
  width: number;
  height: number;
  start: Vec;
  startHeading: number;
  sister: Vec;
  stalls: Stall[];
  surfaces: Array<Rect & { surface: Surface }>;
  defaultSurface: Surface;
  checkpoints: Vec[];
  /** A handcart that rolls back and forth along a lane. */
  cart: { from: Vec; to: Vec; period: number };
  /** A matatu that passes along the road outside the market, for atmosphere only. */
  road: { from: Vec; to: Vec; period: number };
  spots: SoundSpot[];
}

function row(y: number, x0: number, x1: number, labels: string[]): Stall[] {
  const stalls: Stall[] = [];
  const w = 5;
  let i = 0;
  for (let x = x0; x < x1; x += w) {
    stalls.push({ x, y, w: Math.min(w, x1 - x), h: 2, label: labels[i % labels.length] });
    i++;
  }
  return stalls;
}

/**
 * Level 1: Gikomba-style night market, 40 m x 44 m.
 * Three rows of stalls force a zig-zag: east through the first gap, west through
 * the second, east through the third, then north-west to your sister.
 */
export const LEVEL_1: Level = {
  name: 'The night market',
  width: 40,
  height: 44,
  start: { x: 5, y: 3 },
  startHeading: 0,
  sister: { x: 12, y: 40 },
  stalls: [
    ...row(8, 0, 30, ['mitumba clothes', 'shoes', 'fruit', 'phone repair', 'radio repair', 'sukuma wiki']),
    ...row(20, 10, 40, ['mandazi', 'chapati', 'hardware', 'fish', 'tea', 'cloth']),
    ...row(30, 0, 30, ['tomatoes', 'charcoal', 'bags', 'spices', 'sandals', 'mitumba clothes']),
  ],
  surfaces: [
    { x: 0, y: 0, w: 40, h: 8, surface: 'tarmac' },
    { x: 0, y: 22, w: 40, h: 8, surface: 'cardboard' },
  ],
  defaultSurface: 'mud',
  checkpoints: [
    { x: 35, y: 12 },
    { x: 5, y: 24 },
    { x: 35, y: 34 },
  ],
  cart: { from: { x: 14, y: 15 }, to: { x: 38, y: 15 }, period: 14 },
  road: { from: { x: -30, y: -4 }, to: { x: 70, y: -4 }, period: 22 },
  spots: [
    { id: 'radio', sound: 'radio', label: 'Radio repair stall', pos: { x: 22, y: 11 }, gain: 0.5 },
    { id: 'mama', sound: 'callout', label: 'Mama mboga calling', pos: { x: 4, y: 23 }, gain: 0.6 },
    { id: 'fryer', sound: 'sizzle', label: 'Mandazi frying', pos: { x: 28, y: 23 }, gain: 0.45 },
    { id: 'generator', sound: 'generator', label: 'Generator', pos: { x: 38, y: 27 }, gain: 0.35 },
    { id: 'bell', sound: 'bell', label: 'Hawker with a bell', pos: { x: 26, y: 35 }, gain: 0.4 },
  ],
};
