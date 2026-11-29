/**
 * Core discovery: installed `*_libretro.so` files joined with their `.info` metadata.
 * Nothing is hardcoded, so experimental cores appear as soon as they are installed.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { RetroArchCfg } from './cfg';

export interface CoreInfo {
  /** e.g. "mesen_libretro" */
  id: string;
  /** Host path to the .so, if installed. */
  soPath?: string;
  displayName: string;
  coreName: string;
  systemName?: string;
  systemId?: string;
  manufacturer?: string;
  /** Lowercase extensions without dots. */
  extensions: string[];
  /** Database names (== libretro system names), e.g. "Nintendo - Wii U". */
  databases: string[];
  experimental: boolean;
}

const splitPipe = (v: string | undefined) =>
  (v ?? '').split('|').map((s) => s.trim()).filter(Boolean);

export function parseCoreInfo(id: string, text: string): CoreInfo {
  const cfg = RetroArchCfg.parse(text);
  const displayName = cfg.get('display_name') || id;
  return {
    id,
    displayName,
    coreName: cfg.get('corename') || displayName,
    systemName: cfg.get('systemname') || undefined,
    systemId: cfg.get('systemid') || undefined,
    manufacturer: cfg.get('manufacturer') || undefined,
    extensions: splitPipe(cfg.get('supported_extensions')).map((e) => e.toLowerCase()),
    databases: splitPipe(cfg.get('database')),
    experimental: cfg.getBool('is_experimental') ?? false,
  };
}

async function listDir(dir: string): Promise<string[]> {
  try {
    return await fs.readdir(dir);
  } catch {
    return [];
  }
}

/** Installed cores (by id) plus every system name any known info file mentions. */
export interface CoreCatalog {
  cores: Map<string, CoreInfo>;
  systems: Set<string>;
}

export async function loadCores(coresDir: string, infoDirs: string[]): Promise<CoreCatalog> {
  const infos = new Map<string, CoreInfo>();
  // Earlier info dirs take precedence.
  for (const dir of [...infoDirs].reverse()) {
    for (const f of await listDir(dir)) {
      if (!f.endsWith('.info')) continue;
      const id = f.slice(0, -'.info'.length);
      try {
        infos.set(id, parseCoreInfo(id, await fs.readFile(path.join(dir, f), 'utf8')));
      } catch {
        /* unreadable info file: skip */
      }
    }
  }
  const cores = new Map<string, CoreInfo>();
  for (const f of await listDir(coresDir)) {
    if (!f.endsWith('.so')) continue;
    const id = f.slice(0, -'.so'.length);
    const info = infos.get(id) ?? {
      id,
      displayName: prettyCoreId(id),
      coreName: prettyCoreId(id),
      extensions: [],
      databases: [],
      experimental: false,
    };
    cores.set(id, { ...info, soPath: path.join(coresDir, f) });
  }
  const systems = new Set<string>();
  for (const i of infos.values()) for (const d of i.databases) systems.add(d);
  return { cores, systems };
}

/** "xenia_edge_libretro" → "Xenia Edge" (for cores without an .info file). */
export function prettyCoreId(id: string): string {
  return id
    .replace(/_libretro$/, '')
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

export function coreIdFromPath(corePath: string): string {
  return path.basename(corePath).replace(/\.so$/, '');
}

/**
 * Cores that can run `contentPath` for system `dbName`, best matches first:
 * database match + extension match, then database only, then extension only.
 */
export function compatibleCores(
  cores: Iterable<CoreInfo>,
  contentPath: string,
  dbName?: string,
): CoreInfo[] {
  const inner = contentPath.split('#').pop() ?? contentPath;
  const ext = path.extname(inner).slice(1).toLowerCase();
  const system = dbName?.replace(/\.lpl$/i, '');
  const scored: { c: CoreInfo; s: number }[] = [];
  for (const c of cores) {
    const db = system ? c.databases.includes(system) : false;
    const ex = ext ? c.extensions.includes(ext) : false;
    const s = (db ? 2 : 0) + (ex ? 1 : 0);
    if (s > 0) scored.push({ c, s });
  }
  return scored
    .sort((a, b) => b.s - a.s || a.c.displayName.localeCompare(b.c.displayName))
    .map((x) => x.c);
}
