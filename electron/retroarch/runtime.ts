/**
 * RetroArch runtime logs (.lrtl): play time, last played, play count.
 *
 * RetroArch writes these itself whenever content runs with `content_runtime_log` (per core:
 * `<dir>/<core name>/<content>.lrtl`) or `content_runtime_log_aggregate` (`<dir>/<content>.lrtl`).
 * `<dir>` is `runtime_log_directory`, defaulting to `<playlist_directory>/logs`.
 * We only read them; totals are summed across cores so a game played on two cores shows its full
 * time.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { PlayStats } from '../../shared/types';

export interface RuntimeEntry {
  seconds: number;
  lastPlayed?: string;
  playCount: number;
}

/** "1:38:15" → 5895. Tolerates "h:mm:ss" with any hour count. */
export function parseRuntime(v: unknown): number {
  if (typeof v !== 'string') return 0;
  const parts = v.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
}

/** RetroArch names a log after the content file name without extension (archive member if any). */
export function runtimeKey(contentPath: string): string {
  const inner = contentPath.split('#').pop() ?? contentPath;
  return path.basename(inner).replace(/\.[^.]+$/, '');
}

export function parseLrtl(text: string): RuntimeEntry | undefined {
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    const lp = typeof j.last_played === 'string' && j.last_played.trim() ? j.last_played : undefined;
    return {
      seconds: parseRuntime(j.runtime),
      lastPlayed: lp,
      playCount: Number.parseInt(String(j.play_count ?? '0'), 10) || 0,
    };
  } catch {
    return undefined;
  }
}

function merge(a: RuntimeEntry | undefined, b: RuntimeEntry): RuntimeEntry {
  if (!a) return { ...b };
  return {
    seconds: a.seconds + b.seconds,
    playCount: a.playCount + b.playCount,
    // "YYYY-MM-DD HH:MM:SS" sorts lexicographically.
    lastPlayed: [a.lastPlayed, b.lastPlayed].filter(Boolean).sort().pop(),
  };
}

export async function loadRuntimeLogs(dir: string): Promise<Map<string, RuntimeEntry>> {
  const out = new Map<string, RuntimeEntry>();
  const readDir = async (d: string) => {
    try {
      return await fs.readdir(d, { withFileTypes: true });
    } catch {
      return [];
    }
  };
  const addFile = async (file: string) => {
    try {
      const e = parseLrtl(await fs.readFile(file, 'utf8'));
      if (!e) return;
      const key = path.basename(file, '.lrtl');
      out.set(key, merge(out.get(key), e));
    } catch {
      /* unreadable: skip */
    }
  };
  for (const ent of await readDir(dir)) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      for (const f of await readDir(p)) if (f.isFile() && f.name.endsWith('.lrtl')) await addFile(path.join(p, f.name));
    } else if (ent.isFile() && ent.name.endsWith('.lrtl')) {
      await addFile(p);
    }
  }
  return out;
}

export function toPlayStats(e: RuntimeEntry | undefined): PlayStats | undefined {
  if (!e || (e.seconds === 0 && e.playCount === 0 && !e.lastPlayed)) return undefined;
  return { seconds: e.seconds, lastPlayed: e.lastPlayed, playCount: e.playCount };
}
