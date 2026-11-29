/** Owns the running game: launch, stop, exit handling, focus return, logging. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import type { Library } from './retroarch/library';
import {
  buildCommand,
  contentFile,
  formatAppendConfig,
  insideFlatpak,
  launchPrerequisites,
  resolveCore,
  sanitizeEnv,
  spawnGame,
  type RunningGame,
} from './retroarch/launcher';
import { FLATPAK_ID } from './retroarch/paths';
import { log, stateDir } from './log';
import { RetroArchCfg } from './retroarch/cfg';
import type { RetroArchWriter } from './retroarch/writer';
import type { GameEntry, GameState, LaunchResult } from '../shared/types';

export interface GameControllerDeps {
  library: () => Promise<Library>;
  appendConfig: () => Record<string, string>;
  ensureQuitOnClose: () => boolean;
  writer: RetroArchWriter;
  window: () => BrowserWindow | undefined;
  /** Called after RetroArch exits (history/runtime logs changed). */
  onLibraryChanged: () => void;
}

export class GameController {
  private running?: RunningGame & { game: GameEntry };
  private state: GameState = { running: false };
  private killTimer?: NodeJS.Timeout;

  constructor(private deps: GameControllerDeps) {}

  getState(): GameState {
    return this.state;
  }

  isRunning(): boolean {
    return !!this.running;
  }

  private publish(next: GameState): void {
    this.state = next;
    this.deps.window()?.webContents.send('game:state', next);
  }

  async launch(game: GameEntry): Promise<LaunchResult> {
    if (this.running) return { ok: false, error: 'A game is already running' };
    const lib = await this.deps.library();

    const file = contentFile(game.path);
    if (!fs.existsSync(file)) return { ok: false, error: `Game file not found: ${file}` };

    const core = resolveCore({ path: game.path, corePath: game.corePath, system: game.system }, lib.cores);
    if (!core.ok) return { ok: false, error: core.reason };

    // Settings RetroArch needs for a clean round trip (written to retroarch.cfg + change log).
    const notes: string[] = [];
    try {
      const text = fs.existsSync(lib.dirs.cfgFile) ? fs.readFileSync(lib.dirs.cfgFile, 'utf8') : '';
      const need = launchPrerequisites(RetroArchCfg.parse(text).toObject(), { quitOnClose: this.deps.ensureQuitOnClose() });
      if (Object.keys(need).length) {
        const changed = this.deps.writer.updateCfg(
          lib.dirs.cfgFile,
          need,
          'Return to ModernArch when a game is closed (Quit on Close Content = CLI; RetroArch on its own is unaffected)',
        );
        for (const c of changed) {
          log(`retroarch.cfg: ${c.key} ${c.old ?? '(unset)'} -> ${c.new}`);
          notes.push(`RetroArch setting changed: ${c.key} = "${c.new}" (logged)`);
        }
      }
    } catch (e) {
      log(`could not apply launch prerequisites: ${(e as Error).message}`);
      notes.push(`Could not update RetroArch settings: ${(e as Error).message}`);
    }

    // Optional per-launch overrides. Written to RetroArch's Flatpak cache dir, which the sandbox can
    // always read, and never into retroarch.cfg itself.
    let appendConfig: string | undefined;
    const extra = this.deps.appendConfig();
    if (Object.keys(extra).length) {
      appendConfig = path.join(os.homedir(), '.var/app', FLATPAK_ID, 'cache', 'modernarch-launch.cfg');
      fs.mkdirSync(path.dirname(appendConfig), { recursive: true });
      fs.writeFileSync(appendConfig, formatAppendConfig(extra));
    }

    const command = buildCommand({ corePath: core.corePath, contentPath: game.path, appendConfig, sandboxed: insideFlatpak() });
    const logFile = path.join(stateDir(), 'retroarch-last.log');
    log(`launch: ${game.title} | core=${core.corePath} (${core.source}) | ${command.cmd} ${command.args.join(' ')}`);

    const run = spawnGame({
      command,
      env: sanitizeEnv(process.env),
      logFile,
      onExit: (code, signal, durationMs) => this.exited(code, signal, durationMs, logFile),
    });
    this.running = { ...run, game };
    this.publish({
      running: true,
      game: { ...game, coreName: core.core?.displayName ?? game.coreName },
      startedAt: run.startedAt,
    });
    return { ok: true, coreName: core.core?.displayName, coreSource: core.source, notes };
  }

  private exited(code: number | null, signal: NodeJS.Signals | null, durationMs: number, logFile: string): void {
    const game = this.running?.game;
    clearTimeout(this.killTimer);
    this.running = undefined;
    log(`exit: ${game?.title ?? '?'} | code=${code} signal=${signal} | ${Math.round(durationMs / 1000)}s`);
    this.publish({ running: false, lastExit: { game, code, signal, durationMs, logFile } });
    this.deps.onLibraryChanged();
    // Take focus back. On KDE the compositor normally does this already because our fullscreen
    // window is next in the stacking order; this covers other setups.
    const win = this.deps.window();
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      win.webContents.focus();
    }
  }

  /** Asks RetroArch to quit; escalates to `flatpak kill` if it ignores us. */
  stop(): void {
    const r = this.running;
    if (!r) return;
    log(`stop requested: ${r.game.title}`);
    r.child.kill('SIGTERM');
    clearTimeout(this.killTimer);
    this.killTimer = setTimeout(() => {
      if (!this.running) return;
      log('RetroArch did not exit; running flatpak kill');
      const k = insideFlatpak()
        ? spawn('flatpak-spawn', ['--host', 'flatpak', 'kill', FLATPAK_ID], { stdio: 'ignore', env: sanitizeEnv(process.env) })
        : spawn('flatpak', ['kill', FLATPAK_ID], { stdio: 'ignore', env: sanitizeEnv(process.env) });
      k.on('error', () => r.child.kill('SIGKILL'));
    }, 3000);
  }
}
