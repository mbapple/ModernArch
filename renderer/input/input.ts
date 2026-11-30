/**
 * Unified input: gamepads (Gamepad API, polled per frame) + keyboard → semantic Actions.
 *
 * - Directional/page actions auto-repeat while held, accelerating.
 * - Input is ignored while the window is unfocused (e.g. a game is running in front of us).
 * - After focus returns, buttons still held (e.g. the quit combo used in RetroArch) are ignored
 *   until released, so they can't trigger anything here.
 */
import type { Action, Keybinds } from '../../shared/types';

export type ActionHandler = (action: Action) => void;

const REPEATING = new Set<Action>(['up', 'down', 'left', 'right', 'pagePrev', 'pageNext', 'jumpPrev', 'jumpNext']);
const AXIS_THRESHOLD = 0.55;

export interface RepeatTiming {
  initialDelay: number;
  interval: number;
  minInterval: number;
  accel: number;
}

export const DEFAULT_TIMING: RepeatTiming = { initialDelay: 380, interval: 140, minInterval: 45, accel: 0.88 };

/** Pure edge/repeat logic, separated from the browser APIs so it can be unit-tested. */
export class RepeatTracker {
  private held = new Map<Action, { next: number; interval: number }>();
  private blocked = new Set<Action>();

  constructor(private timing: RepeatTiming = DEFAULT_TIMING) {}

  /** Given the set of currently held actions at time `now`, returns actions to fire. */
  update(active: Set<Action>, now: number): Action[] {
    const fire: Action[] = [];
    for (const a of [...this.held.keys()]) if (!active.has(a)) this.held.delete(a);
    for (const a of [...this.blocked]) if (!active.has(a)) this.blocked.delete(a);
    for (const a of active) {
      if (this.blocked.has(a)) continue;
      const h = this.held.get(a);
      if (!h) {
        fire.push(a);
        this.held.set(a, { next: now + this.timing.initialDelay, interval: this.timing.interval });
      } else if (REPEATING.has(a) && now >= h.next) {
        fire.push(a);
        h.interval = Math.max(this.timing.minInterval, h.interval * this.timing.accel);
        h.next = now + h.interval;
      }
    }
    return fire;
  }

  /** Ignore everything currently held until it is released. */
  blockHeld(active: Set<Action>): void {
    for (const a of active) this.blocked.add(a);
    this.held.clear();
  }
}

/** Which actions a gamepad currently holds. */
export function gamepadActions(pad: Gamepad, binds: Keybinds['gamepad']): Set<Action> {
  const out = new Set<Action>();
  pad.buttons.forEach((b, i) => {
    const a = binds[String(i)];
    if (a && (b.pressed || b.value > 0.5)) out.add(a);
  });
  const [x = 0, y = 0] = pad.axes;
  if (x < -AXIS_THRESHOLD) out.add('left');
  if (x > AXIS_THRESHOLD) out.add('right');
  if (y < -AXIS_THRESHOLD) out.add('up');
  if (y > AXIS_THRESHOLD) out.add('down');
  return out;
}

export type CapturedInput = { device: 'gamepad'; input: string } | { device: 'keyboard'; input: string };

export class InputManager {
  private handler: ActionHandler | undefined;
  private capture?: (c: CapturedInput) => void;
  private prevButtons = new Set<string>();
  /** Raw button captured for rebinding: ignore all input until it is released. */
  private swallow?: string;
  private tracker = new RepeatTracker();
  private raf = 0;
  private running = false;
  private wasFocused = true;
  /** Raw text input (on-screen keyboard open): printable keys, Backspace, Enter, Escape. */
  private textHandler?: (key: string) => void;
  /** Called for every dispatched action (interface sounds). */
  private onAction?: (a: Action) => void;
  private binds: Keybinds;

  constructor(binds: Keybinds) {
    this.binds = binds;
  }

  setBinds(binds: Keybinds): void {
    this.binds = binds;
  }

  setHandler(h: ActionHandler | undefined): void {
    this.handler = h;
  }

  /**
   * Delivers the next newly pressed gamepad button or key (instead of an action) — for rebinding.
   * Buttons already held when capture starts are ignored until released.
   */
  captureNext(cb: (c: CapturedInput) => void): () => void {
    this.capture = cb;
    return () => {
      if (this.capture === cb) this.capture = undefined;
    };
  }

  /** Clears the handler only if `h` is still the active one (screens may swap in one commit). */
  clearHandler(h: ActionHandler): void {
    if (this.handler === h) this.handler = undefined;
  }

  setTextHandler(h: ((key: string) => void) | undefined): void {
    this.textHandler = h;
  }

  setActionListener(fn: ((a: Action) => void) | undefined): void {
    this.onAction = fn;
  }

  /**
   * Gamepads are polled once per frame, but only while it can matter: the window is focused and a
   * gamepad is connected. Otherwise (game running in front, no controller) nothing runs at all.
   */
  start(): void {
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('focus', this.update);
    window.addEventListener('blur', this.update);
    document.addEventListener('visibilitychange', this.update);
    window.addEventListener('gamepadconnected', this.update);
    window.addEventListener('gamepaddisconnected', this.update);
    this.update();
  }

  stop(): void {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('focus', this.update);
    window.removeEventListener('blur', this.update);
    document.removeEventListener('visibilitychange', this.update);
    window.removeEventListener('gamepadconnected', this.update);
    window.removeEventListener('gamepaddisconnected', this.update);
    this.setRunning(false);
  }

  private update = () => {
    const pads = navigator.getGamepads().some((p) => p?.connected);
    const focused = this.focused();
    if (!focused) this.wasFocused = false; // block held buttons when focus returns
    this.setRunning(focused && pads);
  };

  private setRunning(on: boolean): void {
    if (on === this.running) return;
    this.running = on;
    if (on) {
      const loop = () => {
        if (!this.running) return;
        this.poll();
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    } else {
      cancelAnimationFrame(this.raf);
      this.prevButtons.clear();
    }
  }

  private dispatch(a: Action): void {
    this.onAction?.(a);
    this.handler?.(a);
  }

  private focused(): boolean {
    return document.hasFocus() && !document.hidden;
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.focused()) return;
    if (this.capture) {
      if (e.repeat) return;
      e.preventDefault();
      const cb = this.capture;
      this.capture = undefined;
      cb({ device: 'keyboard', input: e.key });
      return;
    }
    if (this.textHandler && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault();
      this.textHandler(e.key);
      return;
    }
    const a = this.binds.keyboard[e.key] ?? this.binds.keyboard[e.key.toLowerCase()];
    if (!a) return;
    if (e.repeat && !REPEATING.has(a)) return;
    e.preventDefault();
    this.dispatch(a);
  };

  private poll(): void {
    const active = new Set<Action>();
    const pressed = new Set<string>();
    for (const pad of navigator.getGamepads()) {
      if (!pad || !pad.connected) continue;
      for (const a of gamepadActions(pad, this.binds.gamepad)) active.add(a);
      pad.buttons.forEach((b, i) => (b.pressed || b.value > 0.5) && pressed.add(String(i)));
    }
    const fresh = [...pressed].filter((b) => !this.prevButtons.has(b));
    this.prevButtons = pressed;
    if (this.capture) {
      if (fresh.length && this.focused()) {
        const cb = this.capture;
        this.capture = undefined;
        cb({ device: 'gamepad', input: fresh[0]! });
        // Swallow this press so it doesn't also trigger its (new) action once binds update.
        this.swallow = fresh[0];
      }
      return;
    }
    if (this.swallow !== undefined) {
      if (pressed.has(this.swallow)) return;
      this.swallow = undefined;
      this.tracker.blockHeld(active);
    }
    const focused = this.focused();
    if (!focused) {
      this.wasFocused = false;
      return;
    }
    if (!this.wasFocused) {
      this.wasFocused = true;
      this.tracker.blockHeld(active);
    }
    for (const a of this.tracker.update(active, performance.now())) this.dispatch(a);
  }
}
