/**
 * Frontend-only settings (rows, keybinds, pins…) at $XDG_CONFIG_HOME/modernarch/config.json.
 * Never touches the RetroArch tree.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { defaultConfig, normalizeConfig } from '../../shared/config';
import type { FrontendConfig } from '../../shared/types';

export function configDir(env = process.env, home = os.homedir()): string {
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'modernarch');
}

export function stateDir(env = process.env, home = os.homedir()): string {
  return path.join(env.XDG_STATE_HOME || path.join(home, '.local/state'), 'modernarch');
}

export async function loadConfig(file = path.join(configDir(), 'config.json')): Promise<FrontendConfig> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    return defaultConfig();
  }
  try {
    return normalizeConfig(JSON.parse(text));
  } catch {
    // Keep the unreadable file for inspection instead of silently overwriting it later.
    await fs.rename(file, `${file}.broken-${Date.now()}`).catch(() => {});
    return defaultConfig();
  }
}

export async function saveConfig(
  cfg: FrontendConfig,
  file = path.join(configDir(), 'config.json'),
): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  await fs.writeFile(tmp, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  await fs.rename(tmp, file);
}
