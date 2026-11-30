/**
 * The ONLY code path that writes into the RetroArch tree.
 *
 * Every write:
 *  1. is refused while RetroArch is running (with config_save_on_exit it would overwrite us),
 *  2. backs the file up to $XDG_STATE_HOME/modernarch/backups/ (rotating),
 *  3. is atomic (temp file in the same directory + rename, original mode kept),
 *  4. appends one JSONL line per changed key to $XDG_STATE_HOME/modernarch/retroarch-changes.log.
 */
import fs from 'node:fs';
import path from 'node:path';
import { RetroArchCfg } from './cfg';

export interface ChangeLogEntry {
  ts: string;
  /** cfg: key/value file (revertible per key). playlist: whole-file JSON edit. */
  kind: 'cfg' | 'playlist';
  file: string;
  key: string;
  old: string | null;
  new: string | null;
  reason: string;
  backup?: string;
}

export interface WriterOptions {
  stateDir: string;
  /** True while RetroArch runs (writes are refused). */
  isRetroArchRunning: () => boolean;
  /** Backups kept per file. */
  keepBackups?: number;
  now?: () => Date;
}

export class RetroArchBusyError extends Error {
  constructor() {
    super('RetroArch is running; changes can only be written after it exits');
  }
}

export class RetroArchWriter {
  constructor(private o: WriterOptions) {}

  get changeLogFile(): string {
    return path.join(this.o.stateDir, 'retroarch-changes.log');
  }

  get backupDir(): string {
    return path.join(this.o.stateDir, 'backups');
  }

  /** Applies key/value changes to a retroarch.cfg-format file. Returns the changes made. */
  /** Applies key/value changes to a retroarch.cfg-format file (null deletes). Returns the changes made. */
  updateCfg(file: string, values: Record<string, string | null>, reason: string): ChangeLogEntry[] {
    if (this.o.isRetroArchRunning()) throw new RetroArchBusyError();
    const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const cfg = RetroArchCfg.parse(original);
    const changes = Object.entries(values)
      .map(([k, v]) => (v === null ? cfg.delete(k) : cfg.set(k, v)))
      .filter((c): c is NonNullable<typeof c> => c !== null);
    if (changes.length === 0) return [];
    return this.commit('cfg', file, original, cfg.serialize(), reason, changes.map((c) => ({ key: c.key, old: c.old ?? null, new: c.new ?? null })));
  }

  /** Replaces a whole file (e.g. a playlist) with the given content; `changes` describe it for the log. */
  writeFile(file: string, content: string, reason: string, changes: { key: string; old: string | null; new: string | null }[]): ChangeLogEntry[] {
    if (this.o.isRetroArchRunning()) throw new RetroArchBusyError();
    const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (original === content) return [];
    return this.commit('playlist', file, original, content, reason, changes);
  }

  private commit(
    kind: ChangeLogEntry['kind'],
    file: string,
    original: string,
    next: string,
    reason: string,
    changes: { key: string; old: string | null; new: string | null }[],
  ): ChangeLogEntry[] {
    const now = (this.o.now ?? (() => new Date()))();
    const backup = original ? this.backup(file, original, now) : undefined;

    const tmp = path.join(path.dirname(file), `.${path.basename(file)}.modernarch-${process.pid}.tmp`);
    let mode: number | undefined;
    try {
      mode = fs.statSync(file).mode & 0o777;
    } catch {
      /* new file */
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(tmp, next, { mode: mode ?? 0o644 });
    fs.renameSync(tmp, file);

    const ts = now.toISOString();
    const entries: ChangeLogEntry[] = changes.map((c) => ({ ts, kind, file, ...c, reason, backup }));
    fs.mkdirSync(this.o.stateDir, { recursive: true });
    fs.appendFileSync(this.changeLogFile, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
    return entries;
  }

  private backup(file: string, content: string, now: Date): string {
    fs.mkdirSync(this.backupDir, { recursive: true });
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const base = path.basename(file);
    const dest = path.join(this.backupDir, `${base}.${stamp}`);
    fs.writeFileSync(dest, content);
    // Rotate: keep the newest N backups of this file.
    const keep = this.o.keepBackups ?? 20;
    const mine = fs
      .readdirSync(this.backupDir)
      .filter((f) => f.startsWith(`${base}.`))
      .sort();
    for (const old of mine.slice(0, Math.max(0, mine.length - keep))) {
      fs.rmSync(path.join(this.backupDir, old), { force: true });
    }
    return dest;
  }

  /** Undo one cfg change by writing its old value back (itself logged). */
  revertCfg(entry: Pick<ChangeLogEntry, 'kind' | 'file' | 'key' | 'old'>): ChangeLogEntry[] {
    if (entry.kind !== 'cfg') throw new Error('Only settings changes can be reverted here');
    return this.updateCfg(entry.file, { [entry.key]: entry.old }, `Revert ${entry.key}`);
  }

  /** Recent change-log entries, newest first. */
  readLog(limit = 200): ChangeLogEntry[] {
    try {
      const lines = fs.readFileSync(this.changeLogFile, 'utf8').trim().split('\n').filter(Boolean);
      return lines
        .slice(-limit)
        .reverse()
        .map((l) => {
          const e = JSON.parse(l) as Partial<ChangeLogEntry>;
          return { ...e, kind: e.kind ?? 'cfg' } as ChangeLogEntry; // entries before kinds existed were cfg
        });
    } catch {
      return [];
    }
  }
}
