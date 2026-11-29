/**
 * Sunshine (a systemd user service) can start apps without the graphical session's environment.
 * Without WAYLAND_DISPLAY/DISPLAY, Electron can't open a window. Must run before app 'ready'.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function guessDisplayEnv(
  env: NodeJS.ProcessEnv,
  exists: (p: string) => boolean = fs.existsSync,
  uid: number = os.userInfo().uid,
): Partial<NodeJS.ProcessEnv> {
  if (env.WAYLAND_DISPLAY || env.DISPLAY) return {};
  const runtime = env.XDG_RUNTIME_DIR || `/run/user/${uid}`;
  const out: Partial<NodeJS.ProcessEnv> = {};
  if (!env.XDG_RUNTIME_DIR && exists(runtime)) out.XDG_RUNTIME_DIR = runtime;
  for (const name of ['wayland-0', 'wayland-1']) {
    if (exists(path.join(runtime, name))) return { ...out, WAYLAND_DISPLAY: name };
  }
  if (exists('/tmp/.X11-unix/X0')) return { ...out, DISPLAY: ':0' };
  return out;
}

export function ensureDisplayEnv(): void {
  Object.assign(process.env, guessDisplayEnv(process.env));
}
