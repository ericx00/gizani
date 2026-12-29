// Pure 2D geometry. World units are metres. +x is east, +y is north.
// Heading is in radians, 0 = facing north, positive = turning clockwise (towards east).

export interface Vec {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TAU = Math.PI * 2;

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function forward(heading: number): Vec {
  return { x: Math.sin(heading), y: Math.cos(heading) };
}

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(a: number): number {
  let r = a % TAU;
  if (r <= -Math.PI) r += TAU;
  if (r > Math.PI) r -= TAU;
  return r;
}

/** World bearing (heading that would face the target) from a point. */
export function bearing(from: Vec, to: Vec): number {
  return Math.atan2(to.x - from.x, to.y - from.y);
}

/** Angle of the target relative to where the player faces. 0 = straight ahead, + = to the right. */
export function relativeBearing(from: Vec, heading: number, to: Vec): number {
  return wrapAngle(bearing(from, to) - heading);
}

/** True if a circle of radius r at p overlaps the rectangle. */
export function circleHitsRect(p: Vec, r: number, rect: Rect): boolean {
  const cx = Math.max(rect.x, Math.min(p.x, rect.x + rect.w));
  const cy = Math.max(rect.y, Math.min(p.y, rect.y + rect.h));
  return (p.x - cx) ** 2 + (p.y - cy) ** 2 < r * r;
}

/** Closest point on a rectangle to p. */
export function closestPointOnRect(p: Vec, rect: Rect): Vec {
  return {
    x: Math.max(rect.x, Math.min(p.x, rect.x + rect.w)),
    y: Math.max(rect.y, Math.min(p.y, rect.y + rect.h)),
  };
}

/**
 * Distance along a ray from origin in direction dir (unit vector) to the rectangle,
 * or Infinity if the ray misses. Slab method. Returns 0 if origin is inside.
 */
export function rayRect(origin: Vec, dir: Vec, rect: Rect): number {
  let tmin = -Infinity;
  let tmax = Infinity;
  const axes: Array<[number, number, number, number]> = [
    [origin.x, dir.x, rect.x, rect.x + rect.w],
    [origin.y, dir.y, rect.y, rect.y + rect.h],
  ];
  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return Infinity;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return Infinity;
    }
  }
  if (tmax < 0) return Infinity;
  return Math.max(0, tmin);
}

/** True if the straight segment a→b passes through the rectangle. */
export function segmentHitsRect(a: Vec, b: Vec, rect: Rect): boolean {
  const len = dist(a, b);
  if (len < 1e-9) return circleHitsRect(a, 1e-6, rect);
  const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  return rayRect(a, dir, rect) <= len;
}
