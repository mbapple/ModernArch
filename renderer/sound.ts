/**
 * Interface sounds, synthesized with WebAudio (no assets). Off by default. The audio context is
 * suspended shortly after the last sound so it doesn't keep an audio thread busy while idle.
 */
import type { Action } from '../shared/types';

type Kind = 'move' | 'select' | 'back';

const KIND: Partial<Record<Action, Kind>> = {
  up: 'move', down: 'move', left: 'move', right: 'move',
  pagePrev: 'move', pageNext: 'move', jumpPrev: 'move', jumpNext: 'move',
  confirm: 'select', options: 'select', favorite: 'select', settings: 'select', search: 'select',
  back: 'back',
};

const TONES: Record<Kind, { f0: number; f1: number; dur: number; gain: number; type: OscillatorType }> = {
  move: { f0: 880, f1: 880, dur: 0.035, gain: 0.035, type: 'sine' },
  select: { f0: 660, f1: 990, dur: 0.08, gain: 0.05, type: 'triangle' },
  back: { f0: 520, f1: 330, dur: 0.08, gain: 0.045, type: 'triangle' },
};

let ctx: AudioContext | undefined;
let idle: number | undefined;

export function playForAction(a: Action): void {
  const kind = KIND[a];
  if (!kind) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const t = TONES[kind];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = t.type;
    osc.frequency.setValueAtTime(t.f0, now);
    osc.frequency.exponentialRampToValueAtTime(t.f1, now + t.dur);
    amp.gain.setValueAtTime(t.gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + t.dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + t.dur + 0.01);
    window.clearTimeout(idle);
    idle = window.setTimeout(() => void ctx?.suspend(), 800);
  } catch {
    /* no audio device: stay silent */
  }
}
