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

export class InputManager {
  private handler: ActionHandler | undefined;
  private tracker = new RepeatTracker();
  private raf = 0;
  private wasFocused = true;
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

  /** Clears the handler only if `h` is still the active one (screens may swap in one commit). */
  clearHandler(h: ActionHandler): void {
    if (this.handler === h) this.handler = undefined;
  }

  start(): void {
    window.addEventListener('keydown', this.onKey);
    const loop = () => {
      this.poll();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    window.removeEventListener('keydown', this.onKey);
    cancelAnimationFrame(this.raf);
  }

  private focused(): boolean {
    return document.hasFocus() && !document.hidden;
  }

  private onKey = (e: KeyboardEvent) => {
    if (!this.focused()) return;
    const a = this.binds.keyboard[e.key] ?? this.binds.keyboard[e.key.toLowerCase()];
    if (!a) return;
    if (e.repeat && !REPEATING.has(a)) return;
    e.preventDefault();
    this.handler?.(a);
  };

  private poll(): void {
    const active = new Set<Action>();
    for (const pad of navigator.getGamepads()) {
      if (!pad || !pad.connected) continue;
      for (const a of gamepadActions(pad, this.binds.gamepad)) active.add(a);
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
    for (const a of this.tracker.update(active, performance.now())) this.handler?.(a);
  }
}
