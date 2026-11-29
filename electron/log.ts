/** Minimal append-only app log at $XDG_STATE_HOME/modernarch/modernarch.log. */
import fs from 'node:fs';
import path from 'node:path';
import { stateDir } from './store/frontendConfig';

export { stateDir };

const MAX_BYTES = 1_000_000;

export function log(line: string): void {
  const file = path.join(stateDir(), 'modernarch.log');
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Simple rotation so the log can't grow without bound.
    try {
      if (fs.statSync(file).size > MAX_BYTES) fs.renameSync(file, `${file}.1`);
    } catch {
      /* no file yet */
    }
    fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`);
  } catch {
    /* logging must never break the app */
  }
  if (process.env.VITE_DEV_SERVER_URL) console.log(line);
}
