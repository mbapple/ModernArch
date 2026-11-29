/**
 * Locates the Flatpak RetroArch config tree and resolves the directories configured in
 * retroarch.cfg to host paths.
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import type { RetroArchCfg } from './cfg';

export const FLATPAK_ID = 'org.libretro.RetroArch';

export function defaultRetroArchRoot(home = os.homedir()): string {
  return path.join(home, '.var/app', FLATPAK_ID, 'config/retroarch');
}

/**
 * Host locations of the Flatpak's `/app` tree (read-only files shipped with the Flatpak, e.g.
 * bundled core info files). User installs take precedence over system installs.
 */
export function flatpakAppDirs(home = os.homedir()): string[] {
  return [
    path.join(home, '.local/share/flatpak/app', FLATPAK_ID, 'current/active/files'),
    path.join('/var/lib/flatpak/app', FLATPAK_ID, 'current/active/files'),
  ];
}

export interface ResolveContext {
  root: string;
  home: string;
  /** Existing host dirs that `/app` maps to; first one that exists wins. */
  appDirs: string[];
  exists?: (p: string) => boolean;
}

/**
 * Converts a path as RetroArch (inside the sandbox) sees it into a host path.
 * - `~` → home (the Flatpak shares $HOME with the host)
 * - `:` → RetroArch's config root
 * - `/app/...` → the Flatpak's deployed files on the host
 * Returns undefined for empty / "default".
 */
export function toHostPath(value: string | undefined, ctx: ResolveContext): string | undefined {
  if (!value || value === 'default') return undefined;
  const exists = ctx.exists ?? fs.existsSync;
  let p = value;
  if (p === '~' || p.startsWith('~/')) p = path.join(ctx.home, p.slice(1));
  else if (p.startsWith(':/') || p === ':') p = path.join(ctx.root, p.slice(1));
  if (p === '/app' || p.startsWith('/app/')) {
    const rel = p.slice('/app'.length);
    for (const dir of ctx.appDirs) {
      const candidate = path.join(dir, rel);
      if (exists(candidate)) return candidate;
    }
    // Fall back to the first mapping so callers get a meaningful (if missing) path.
    return ctx.appDirs[0] ? path.join(ctx.appDirs[0], rel) : p;
  }
  return path.normalize(p);
}

/** Inverse of toHostPath for paths we hand to RetroArch (cores, content). Host == sandbox for $HOME. */
export function toSandboxPath(hostPath: string, ctx: ResolveContext): string {
  for (const dir of ctx.appDirs) {
    if (hostPath === dir || hostPath.startsWith(dir + path.sep)) {
      return '/app' + hostPath.slice(dir.length);
    }
  }
  return hostPath;
}

export interface RetroArchDirs {
  root: string;
  cfgFile: string;
  playlists: string;
  thumbnails: string;
  cores: string;
  /** Searched in order; user-downloaded info files first, then Flatpak-bundled ones. */
  coreInfo: string[];
  assets: string;
  system: string;
  /** Per-core/per-game override .cfg/.opt files. */
  overrides: string;
  /** Candidate locations for content_history.lpl, most specific first. */
  historyFiles: string[];
  /** Runtime logs (.lrtl) root: runtime_log_directory or <playlists>/logs. */
  runtimeLogs: string;
  /** Candidate locations for content_favorites.lpl, most specific first. */
  favoritesFiles: string[];
}

/**
 * RetroArch ≥ 1.16 stores history/favorites at `content_<kind>_path` (by default
 * `playlists/builtin/`), or in `content_<kind>_directory` when that is set. Older versions put
 * them in the playlist directory or the config root.
 */
function specialPlaylistCandidates(
  cfg: RetroArchCfg | undefined,
  ctx: ResolveContext,
  kind: 'history' | 'favorites',
  playlistsDir: string,
): string[] {
  const file = `content_${kind}.lpl`;
  const dir = toHostPath(cfg?.get(`content_${kind}_directory`), ctx);
  const explicit = toHostPath(cfg?.get(`content_${kind}_path`), ctx);
  const list = [
    ...(dir ? [path.join(dir, file)] : []),
    ...(explicit ? [explicit] : []),
    path.join(playlistsDir, 'builtin', file),
    path.join(playlistsDir, file),
    path.join(ctx.root, file),
  ];
  return list.filter((v, i) => list.indexOf(v) === i);
}

export function resolveDirs(cfg: RetroArchCfg | undefined, ctx: ResolveContext): RetroArchDirs {
  const r = (key: string, fallback: string) => toHostPath(cfg?.get(key), ctx) ?? fallback;
  const cores = r('libretro_directory', path.join(ctx.root, 'cores'));
  const info = toHostPath(cfg?.get('libretro_info_path'), ctx);
  const coreInfo = [
    ...(info ? [info] : []),
    path.join(ctx.root, 'cores'),
    path.join(ctx.root, 'info'),
    ...ctx.appDirs.map((d) => path.join(d, 'share/libretro/info')),
  ].filter((v, i, a) => a.indexOf(v) === i);
  const playlists = r('playlist_directory', path.join(ctx.root, 'playlists'));
  return {
    root: ctx.root,
    cfgFile: path.join(ctx.root, 'retroarch.cfg'),
    playlists,
    historyFiles: specialPlaylistCandidates(cfg, ctx, 'history', playlists),
    runtimeLogs: r('runtime_log_directory', path.join(playlists, 'logs')),
    favoritesFiles: specialPlaylistCandidates(cfg, ctx, 'favorites', playlists),
    thumbnails: r('thumbnails_directory', path.join(ctx.root, 'thumbnails')),
    cores,
    coreInfo,
    assets: r('assets_directory', path.join(ctx.root, 'assets')),
    system: r('system_directory', path.join(ctx.root, 'system')),
    overrides: r('rgui_config_directory', path.join(ctx.root, 'config')),
  };
}
