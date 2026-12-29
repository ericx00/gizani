import { forward } from '../game/geometry';
import type { World } from '../game/world';

export interface MapOptions {
  /** 0..1: how much of the walked path to draw (the reveal animates this). */
  pathProgress: number;
  /** Live spectator view: draw the player, the cart and pulsing sound rings. */
  live: boolean;
  /** Seconds, drives the pulsing rings. */
  clock: number;
  /** 0..1 fade for stalls and labels (the "lights coming back on"). */
  lights: number;
}

const C = {
  stall: 'rgba(214, 170, 96, ',
  label: 'rgba(240, 232, 214, ',
  ring: 'rgba(120, 200, 255, ',
  sister: '#ffd27a',
  path: '#ffffff',
  bump: '#ff6b5e',
  cart: '#ff9f43',
};

/** Draws the market from above: the reveal at the end, or the live view for recording. */
export function drawMap(canvas: HTMLCanvasElement, world: World, o: MapOptions): void {
  const dpr = window.devicePixelRatio || 1;
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  const g = canvas.getContext('2d');
  if (!g) return;
  const L = world.level;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, cssW, cssH);
  g.fillStyle = '#000';
  g.fillRect(0, 0, cssW, cssH);

  const pad = 24;
  const scale = Math.min((cssW - pad * 2) / L.width, (cssH - pad * 2) / L.height);
  const ox = (cssW - L.width * scale) / 2;
  const oy = (cssH - L.height * scale) / 2;
  const X = (x: number) => ox + x * scale;
  const Y = (y: number) => oy + (L.height - y) * scale; // north is up

  const lights = Math.max(0, Math.min(1, o.lights));

  // Market boundary.
  g.strokeStyle = `rgba(255,255,255,${0.15 * lights})`;
  g.lineWidth = 1;
  g.strokeRect(X(0), Y(L.height), L.width * scale, L.height * scale);

  // Stalls.
  g.font = `${Math.max(9, scale * 0.55)}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const s of L.stalls) {
    g.fillStyle = `${C.stall}${0.55 * lights})`;
    g.fillRect(X(s.x) + 1, Y(s.y + s.h) + 1, s.w * scale - 2, s.h * scale - 2);
    g.fillStyle = `${C.label}${0.75 * lights})`;
    g.fillText(s.label, X(s.x + s.w / 2), Y(s.y + s.h / 2));
  }

  // Cart lane.
  g.setLineDash([4, 6]);
  g.strokeStyle = `rgba(255,159,67,${0.35 * lights})`;
  g.beginPath();
  g.moveTo(X(L.cart.from.x), Y(L.cart.from.y));
  g.lineTo(X(L.cart.to.x), Y(L.cart.to.y));
  g.stroke();
  g.setLineDash([]);

  // Sound sources as rings.
  const ring = (x: number, y: number, color: string, phase: number) => {
    for (let k = 0; k < 3; k++) {
      const t = (o.clock * 0.6 + phase + k / 3) % 1;
      g.strokeStyle = `${color}${(1 - t) * 0.6})`;
      g.beginPath();
      g.arc(X(x), Y(y), 4 + t * scale * 2.2, 0, Math.PI * 2);
      g.stroke();
    }
  };
  L.spots.forEach((s, i) => {
    ring(s.pos.x, s.pos.y, C.ring, i * 0.21);
    g.fillStyle = `${C.label}${0.8 * Math.max(lights, o.live ? 0.6 : 0)})`;
    g.fillText(s.label, X(s.pos.x), Y(s.pos.y) - scale * 1.1);
  });

  // Sister.
  ring(L.sister.x, L.sister.y, 'rgba(255,210,122,', 0.5);
  g.fillStyle = C.sister;
  g.beginPath();
  g.arc(X(L.sister.x), Y(L.sister.y), Math.max(4, scale * 0.35), 0, Math.PI * 2);
  g.fill();

  // Walked path.
  const pts = world.path;
  const n = Math.max(1, Math.floor(pts.length * Math.max(0, Math.min(1, o.pathProgress))));
  if (n > 1) {
    g.strokeStyle = C.path;
    g.lineWidth = 2;
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(X(pts[0].x), Y(pts[0].y));
    for (let i = 1; i < n; i++) {
      // Respawns jump: lift the pen when two samples are far apart.
      const jump = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) > 3;
      if (jump) g.moveTo(X(pts[i].x), Y(pts[i].y));
      else g.lineTo(X(pts[i].x), Y(pts[i].y));
    }
    g.stroke();
  }
  if (!o.live) {
    g.fillStyle = C.bump;
    for (const b of world.bumpPoints) {
      g.beginPath();
      g.arc(X(b.x), Y(b.y), 3, 0, Math.PI * 2);
      g.fill();
    }
  }

  if (o.live) {
    const c = world.cart;
    g.fillStyle = C.cart;
    g.fillRect(X(c.x) - scale * 0.5, Y(c.y) - scale * 0.35, scale, scale * 0.7);
    // Player with a cone showing where they face.
    const p = world.pos;
    const f = forward(world.heading);
    const side = { x: -f.y, y: f.x };
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.moveTo(X(p.x), Y(p.y));
    g.lineTo(X(p.x + f.x * 6 + side.x * 2.5), Y(p.y + f.y * 6 + side.y * 2.5));
    g.lineTo(X(p.x + f.x * 6 - side.x * 2.5), Y(p.y + f.y * 6 - side.y * 2.5));
    g.closePath();
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(X(p.x), Y(p.y), Math.max(4, scale * 0.3), 0, Math.PI * 2);
    g.fill();
  }
}
