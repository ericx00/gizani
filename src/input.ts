import type { Input } from './game/world';

/**
 * Keyboard, mouse and touch, all mapped to the same few actions.
 * Keys: ←/→ or A/D turn, ↑ or W walk (hold), Space or C clap, Shift listen closely.
 * Pointer: drag sideways to turn, press and hold to walk, double-tap to clap.
 */
export class Controls {
  private keys = new Set<string>();
  private dragDelta = 0;
  private holdWalk = false;
  private pointerId: number | null = null;
  private downAt = 0;
  private downX = 0;
  private lastX = 0;
  private moved = 0;
  private holdTimer = 0;
  private lastTap = 0;
  onClap: () => void = () => {};
  onKey: (key: string) => void = () => {};

  constructor(private readonly surface: HTMLElement) {
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    window.addEventListener('blur', () => this.keys.clear());
    surface.addEventListener('pointerdown', this.pointerdown);
    surface.addEventListener('pointermove', this.pointermove);
    surface.addEventListener('pointerup', this.pointerup);
    surface.addEventListener('pointercancel', this.pointerup);
  }

  private keydown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    // Let buttons, links and checkboxes keep their own keys; only Escape passes through.
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, summary, a, select, textarea')) {
      if (k === 'escape') this.onKey(k);
      return;
    }
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    this.keys.add(k);
    if (k === ' ' || k === 'c') this.onClap();
    this.onKey(k);
  };

  private keyup = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  private pointerdown = (e: PointerEvent) => {
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    this.surface.setPointerCapture(e.pointerId);
    this.downAt = performance.now();
    this.downX = this.lastX = e.clientX;
    this.moved = 0;
    window.clearTimeout(this.holdTimer);
    this.holdTimer = window.setTimeout(() => {
      if (this.moved < 12) this.holdWalk = true;
    }, 220);
  };

  private pointermove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    const dx = e.clientX - this.lastX;
    this.lastX = e.clientX;
    this.moved = Math.max(this.moved, Math.abs(e.clientX - this.downX));
    // About 180 degrees for a drag across a laptop screen.
    this.dragDelta += dx * 0.006;
  };

  private pointerup = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    window.clearTimeout(this.holdTimer);
    const quick = performance.now() - this.downAt < 220 && this.moved < 12;
    if (quick) {
      const now = performance.now();
      if (now - this.lastTap < 350) {
        this.onClap();
        this.lastTap = 0;
      } else this.lastTap = now;
    }
    this.holdWalk = false;
    this.pointerId = null;
  };

  read(): Input {
    const k = this.keys;
    const turn = (k.has('arrowright') || k.has('d') ? 1 : 0) - (k.has('arrowleft') || k.has('a') ? 1 : 0);
    const delta = this.dragDelta;
    this.dragDelta = 0;
    return {
      turn,
      turnDelta: delta,
      walk: k.has('arrowup') || k.has('w') || this.holdWalk,
      focus: k.has('shift'),
    };
  }
}
