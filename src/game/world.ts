import {
  type Vec,
  circleHitsRect,
  closestPointOnRect,
  dist,
  forward,
  rayRect,
  relativeBearing,
  segmentHitsRect,
  wrapAngle,
} from './geometry';
import type { Level, Surface } from './level';

export const WALK_SPEED = 1.4; // m/s, a careful walk
export const TURN_SPEED = Math.PI * 0.6; // rad/s with keys
export const STRIDE = 0.7; // metres between footsteps
export const PLAYER_RADIUS = 0.3;
export const WIN_RADIUS = 1.5;
export const CHECKPOINT_RADIUS = 2.5;
export const CART_HIT_RADIUS = 0.9;
export const BUMP_COOLDOWN = 0.6;
export const HIT_GRACE = 2.5;
export const CLAPS_PER_LEVEL = 5;
export const ECHO_RANGE = 15;
export const PATH_SAMPLE = 0.25; // seconds

export interface Input {
  /** -1 turn left … +1 turn right (keys). */
  turn: number;
  /** Extra turn in radians this frame (mouse or touch drag). */
  turnDelta: number;
  walk: boolean;
  /** Hold to listen closely: the market quietens, you can't walk. */
  focus: boolean;
}

export type GameEvent =
  | { type: 'footstep'; surface: Surface; pos: Vec }
  | { type: 'bump'; at: Vec; label: string }
  | { type: 'checkpoint'; index: number }
  | { type: 'hit'; at: Vec }
  | { type: 'respawn'; pos: Vec }
  | { type: 'won' };

export interface Echo {
  /** Direction of the echo, relative to where the player faces. */
  relative: number;
  distance: number;
  point: Vec;
  label: string;
}

export function surfaceAt(level: Level, p: Vec): Surface {
  for (const s of level.surfaces) {
    if (p.x >= s.x && p.x < s.x + s.w && p.y >= s.y && p.y < s.y + s.h) return s.surface;
  }
  return level.defaultSurface;
}

/** Position of the handcart at time t: rolls from → to, then back. */
export function cartPosition(level: Level, t: number): Vec {
  const { from, to, period } = level.cart;
  const phase = (((t % period) + period) % period) / period;
  const k = phase < 0.5 ? phase * 2 : 2 - phase * 2;
  const eased = k * k * (3 - 2 * k); // slows at the ends, like someone pushing and turning
  return { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased };
}

/** Matatu on the road: drives from → to once per period. */
export function roadPosition(level: Level, t: number): Vec {
  const { from, to, period } = level.road;
  const phase = (((t % period) + period) % period) / period;
  return { x: from.x + (to.x - from.x) * phase, y: from.y + (to.y - from.y) * phase };
}

/** True if any stall stands between a and b (used to muffle sounds behind stalls). */
export function lineBlocked(level: Level, a: Vec, b: Vec): boolean {
  return level.stalls.some((s) => segmentHitsRect(a, b, s));
}

/** Nearest wall or stall along a ray, within range. */
export function raycast(level: Level, origin: Vec, heading: number, range: number): { distance: number; label: string } | null {
  const dir = forward(heading);
  let best = range;
  let label = '';
  for (const s of level.stalls) {
    const d = rayRect(origin, dir, s);
    if (d < best) {
      best = d;
      label = s.label;
    }
  }
  // Market edges (walls of the surrounding buildings).
  const edges: Array<[number, string]> = [];
  if (dir.x > 1e-9) edges.push([(level.width - origin.x) / dir.x, 'wall']);
  if (dir.x < -1e-9) edges.push([-origin.x / dir.x, 'wall']);
  if (dir.y > 1e-9) edges.push([(level.height - origin.y) / dir.y, 'wall']);
  if (dir.y < -1e-9) edges.push([-origin.y / dir.y, 'wall']);
  for (const [d, l] of edges) {
    if (d >= 0 && d < best) {
      best = d;
      label = l;
    }
  }
  return label ? { distance: best, label } : null;
}

export class World {
  readonly level: Level;
  pos: Vec;
  heading: number;
  time = 0;
  status: 'playing' | 'won' = 'playing';
  checkpointIndex = 0;
  clapsLeft = CLAPS_PER_LEVEL;
  bumps = 0;
  hits = 0;
  distanceWalked = 0;
  readonly path: Vec[] = [];
  readonly bumpPoints: Vec[] = [];
  private strideAcc = 0;
  private bumpCooldown = 0;
  private hitGrace = 0;
  private sampleAcc = 0;

  constructor(level: Level) {
    this.level = level;
    this.pos = { ...level.start };
    this.heading = level.startHeading;
    this.path.push({ ...this.pos });
  }

  get cart(): Vec {
    return cartPosition(this.level, this.time);
  }

  get matatu(): Vec {
    return roadPosition(this.level, this.time);
  }

  /** Angle to your sister relative to where you face. */
  get sisterBearing(): number {
    return relativeBearing(this.pos, this.heading, this.level.sister);
  }

  get sisterDistance(): number {
    return dist(this.pos, this.level.sister);
  }

  respawnPoint(): Vec {
    return this.checkpointIndex === 0 ? { ...this.level.start } : { ...this.level.checkpoints[this.checkpointIndex - 1] };
  }

  private blockedAt(p: Vec): { label: string; at: Vec } | null {
    const L = this.level;
    if (p.x < PLAYER_RADIUS) return { label: 'wall', at: { x: 0, y: p.y } };
    if (p.x > L.width - PLAYER_RADIUS) return { label: 'wall', at: { x: L.width, y: p.y } };
    if (p.y < PLAYER_RADIUS) return { label: 'wall', at: { x: p.x, y: 0 } };
    if (p.y > L.height - PLAYER_RADIUS) return { label: 'wall', at: { x: p.x, y: L.height } };
    for (const s of L.stalls) {
      if (circleHitsRect(p, PLAYER_RADIUS, s)) return { label: s.label, at: closestPointOnRect(p, s) };
    }
    return null;
  }

  update(dt: number, input: Input): GameEvent[] {
    const events: GameEvent[] = [];
    if (this.status !== 'playing') return events;
    this.time += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.hitGrace = Math.max(0, this.hitGrace - dt);

    this.heading = wrapAngle(this.heading + input.turn * TURN_SPEED * dt + input.turnDelta);

    if (input.walk && !input.focus) {
      const f = forward(this.heading);
      const step = WALK_SPEED * dt;
      const next = { x: this.pos.x + f.x * step, y: this.pos.y + f.y * step };
      const block = this.blockedAt(next);
      if (block) {
        if (this.bumpCooldown === 0) {
          this.bumps++;
          this.bumpPoints.push({ ...block.at });
          events.push({ type: 'bump', at: block.at, label: block.label });
          this.bumpCooldown = BUMP_COOLDOWN;
        }
      } else {
        this.pos = next;
        this.distanceWalked += step;
        this.strideAcc += step;
        if (this.strideAcc >= STRIDE) {
          this.strideAcc -= STRIDE;
          events.push({ type: 'footstep', surface: surfaceAt(this.level, this.pos), pos: { ...this.pos } });
        }
      }
    }

    const cps = this.level.checkpoints;
    if (this.checkpointIndex < cps.length && dist(this.pos, cps[this.checkpointIndex]) < CHECKPOINT_RADIUS) {
      events.push({ type: 'checkpoint', index: this.checkpointIndex });
      this.checkpointIndex++;
    }

    if (this.hitGrace === 0 && dist(this.pos, this.cart) < CART_HIT_RADIUS) {
      this.hits++;
      events.push({ type: 'hit', at: { ...this.pos } });
      this.pos = this.respawnPoint();
      this.hitGrace = HIT_GRACE;
      events.push({ type: 'respawn', pos: { ...this.pos } });
      this.path.push({ ...this.pos });
    }

    this.sampleAcc += dt;
    if (this.sampleAcc >= PATH_SAMPLE) {
      this.sampleAcc = 0;
      const last = this.path[this.path.length - 1];
      if (!last || dist(last, this.pos) > 0.05) this.path.push({ ...this.pos });
    }

    if (this.sisterDistance < WIN_RADIUS) {
      this.status = 'won';
      this.path.push({ ...this.pos });
      events.push({ type: 'won' });
    }
    return events;
  }

  /**
   * Clap: sends sound out in eight directions; each wall or stall within range answers
   * with an echo. Returns null when no claps are left.
   */
  clap(): Echo[] | null {
    if (this.clapsLeft <= 0 || this.status !== 'playing') return null;
    this.clapsLeft--;
    const echoes: Echo[] = [];
    for (let i = 0; i < 8; i++) {
      const relative = wrapAngle((i * Math.PI) / 4);
      const h = this.heading + relative;
      const hit = raycast(this.level, this.pos, h, ECHO_RANGE);
      if (hit) {
        const f = forward(h);
        echoes.push({
          relative,
          distance: hit.distance,
          point: { x: this.pos.x + f.x * hit.distance, y: this.pos.y + f.y * hit.distance },
          label: hit.label,
        });
      }
    }
    return echoes;
  }
}
