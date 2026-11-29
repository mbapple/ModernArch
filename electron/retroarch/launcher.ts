/**
 * Launching games in Flatpak RetroArch.
 *
 * Stream continuity (Sunshine): ModernArch is the Sunshine app and never exits when a game
 * starts. RetroArch runs as our child process, appears fullscreen above our (still fullscreen)
 * window on the same display, and when it exits the compositor hands focus back to us. One
 * process tree for the whole session → Sunshine keeps one stream open from menu to game and back.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compatibleCores, coreIdFromPath, type CoreInfo } from './cores';
import { FLATPAK_ID } from './paths';
import { DETECT } from './playlist';

export interface LaunchRequest {
  /** Content path as stored in the playlist (may include `archive#member`). */
  path: string;
  /** Associated core (entry or playlist default), as stored by RetroArch. */
  corePath?: string;
  /** db_name without .lpl, used to pick a compatible core when none is associated. */
  system?: string;
}

export type CoreResolution =
  | { ok: true; corePath: string; core?: CoreInfo; source: 'associated' | 'installed-by-id' | 'compatible' }
  | { ok: false; reason: string };

function expandHome(p: string, home: string): string {
  return p === '~' || p.startsWith('~/') ? path.join(home, p.slice(1)) : p;
}

/**
 * Picks the core to run: the associated core if its .so exists; else the installed core with the
 * same id (handles playlists written on another machine/path); else the best compatible core.
 */
export function resolveCore(
  req: LaunchRequest,
  cores: Map<string, CoreInfo>,
  home = os.homedir(),
  exists: (p: string) => boolean = fs.existsSync,
): CoreResolution {
  if (req.corePath && req.corePath !== DETECT) {
    const p = expandHome(req.corePath, home);
    const id = coreIdFromPath(p);
    if (exists(p)) return { ok: true, corePath: p, core: cores.get(id), source: 'associated' };
    const installed = cores.get(id);
    if (installed?.soPath) return { ok: true, corePath: installed.soPath, core: installed, source: 'installed-by-id' };
  }
  const best = compatibleCores(cores.values(), req.path, req.system).find((c) => c.soPath);
  if (best?.soPath) return { ok: true, corePath: best.soPath, core: best, source: 'compatible' };
  return {
    ok: false,
    reason: req.corePath && req.corePath !== DETECT
      ? `Core not installed: ${path.basename(req.corePath)}`
      : 'No core is associated with this game and no installed core supports it',
  };
}

/** The file on disk for a content path (strips an `#archive-member` suffix). */
export function contentFile(contentPath: string): string {
  const i = contentPath.indexOf('#');
  return i >= 0 ? contentPath.slice(0, i) : contentPath;
}

/** Are we ourselves inside a Flatpak sandbox (e.g. run from a Flatpak terminal)? */
export function insideFlatpak(env: NodeJS.ProcessEnv = process.env, exists = fs.existsSync): boolean {
  return !!env.FLATPAK_ID || exists('/.flatpak-info');
}

export interface Command {
  cmd: string;
  args: string[];
}

export function buildCommand(opts: {
  corePath: string;
  contentPath: string;
  appendConfig?: string;
  sandboxed?: boolean;
}): Command {
  const ra = ['run', FLATPAK_ID, '-L', opts.corePath, opts.contentPath];
  if (opts.appendConfig) ra.push('--appendconfig', opts.appendConfig);
  return opts.sandboxed
    ? { cmd: 'flatpak-spawn', args: ['--host', 'flatpak', ...ra] }
    : { cmd: 'flatpak', args: ra };
}

/** Variables an AppImage/Electron sets that must not leak into the RetroArch Flatpak. */
const DROP_VARS = [
  'APPIMAGE', 'APPDIR', 'ARGV0', 'OWD', 'APPIMAGE_SILENT_INSTALL',
  'LD_LIBRARY_PATH', 'LD_PRELOAD', 'GSETTINGS_SCHEMA_DIR', 'GDK_PIXBUF_MODULE_FILE',
  'GIO_MODULE_DIR', 'GTK_PATH', 'GTK_EXE_PREFIX', 'GTK_DATA_PREFIX', 'QT_PLUGIN_PATH',
  'PYTHONHOME', 'PYTHONPATH', 'PERLLIB', 'ORIGINAL_XDG_CURRENT_DESKTOP',
  'VITE_DEV_SERVER_URL', 'NODE_OPTIONS', 'NODE_ENV', 'GOOGLE_API_KEY',
];
const DROP_PREFIXES = ['ELECTRON_', 'CHROME_', 'MODERNARCH_SCREENSHOT'];
const PATH_LISTS = ['PATH', 'XDG_DATA_DIRS', 'XDG_CONFIG_DIRS'];

/** Returns a copy of env safe to hand to `flatpak run`. */
export function sanitizeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const appdir = env.APPDIR;
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) continue;
    if (DROP_VARS.includes(k) || DROP_PREFIXES.some((p) => k.startsWith(p))) continue;
    out[k] = v;
  }
  // AppRun prepends $APPDIR/... entries to search paths; remove them.
  if (appdir) {
    for (const k of PATH_LISTS) {
      const v = out[k];
      if (!v) continue;
      const kept = v.split(':').filter((p) => p && !p.startsWith(appdir));
      if (kept.length) out[k] = kept.join(':');
      else delete out[k];
    }
  }
  return out;
}

/** retroarch.cfg-format text for --appendconfig. */
export function formatAppendConfig(values: Record<string, string>): string {
  return Object.entries(values)
    .filter(([k, v]) => /^[A-Za-z0-9_.-]+$/.test(k) && !/["\n]/.test(v))
    .map(([k, v]) => `${k} = "${v}"`)
    .join('\n') + '\n';
}

export interface RunningGame {
  child: ChildProcess;
  startedAt: number;
}

export interface SpawnOptions {
  command: Command;
  env: NodeJS.ProcessEnv;
  logFile?: string;
  onExit: (code: number | null, signal: NodeJS.Signals | null, durationMs: number) => void;
}

/** Starts RetroArch attached to us (not detached), with output to a log file for debugging. */
export function spawnGame(o: SpawnOptions): RunningGame {
  let out: number | 'ignore' = 'ignore';
  if (o.logFile) {
    try {
      fs.mkdirSync(path.dirname(o.logFile), { recursive: true });
      out = fs.openSync(o.logFile, 'w');
    } catch {
      out = 'ignore';
    }
  }
  const startedAt = Date.now();
  const child = spawn(o.command.cmd, o.command.args, { env: o.env, stdio: ['ignore', out, out] });
  if (typeof out === 'number') fs.closeSync(out); // child holds its own copy
  let done = false;
  const finish = (code: number | null, signal: NodeJS.Signals | null) => {
    if (done) return;
    done = true;
    o.onExit(code, signal, Date.now() - startedAt);
  };
  child.on('exit', finish);
  child.on('error', () => finish(127, null)); // e.g. flatpak not found
  return { child, startedAt };
}

/**
 * retroarch.cfg settings ModernArch needs for a good round trip, given current values.
 * `quit_on_close_content`: 0 = off (Close Content drops into RetroArch's menu), 1 = always,
 * 2 = only for content started from the command line — i.e. our launches; RetroArch used on its
 * own is unaffected.
 */
export function launchPrerequisites(current: Record<string, string | undefined>, opts: { quitOnClose: boolean }): Record<string, string> {
  const need: Record<string, string> = {};
  if (opts.quitOnClose) {
    const v = current.quit_on_close_content;
    if (v !== '1' && v !== '2') need.quit_on_close_content = '2';
  }
  return need;
}

/** Is a RetroArch Flatpak instance running (ours or one the user opened)? */
export function retroArchInstanceRunning(sandboxed = insideFlatpak()): boolean {
  const args = ['ps', '--columns=application'];
  const r = sandboxed
    ? spawnSync('flatpak-spawn', ['--host', 'flatpak', ...args], { encoding: 'utf8', timeout: 3000 })
    : spawnSync('flatpak', args, { encoding: 'utf8', timeout: 3000 });
  return r.status === 0 && r.stdout.split('\n').some((l) => l.trim() === FLATPAK_ID);
}
