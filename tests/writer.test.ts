import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RetroArchBusyError, RetroArchWriter } from '../electron/retroarch/writer';
import { launchPrerequisites } from '../electron/retroarch/launcher';

function setup(running = false) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ma-writer-'));
  const cfg = path.join(tmp, 'retroarch.cfg');
  fs.writeFileSync(cfg, '# keep me\nvideo_driver = "vulkan"\nquit_on_close_content = "0"\n', { mode: 0o600 });
  let t = 0;
  const w = new RetroArchWriter({
    stateDir: path.join(tmp, 'state'),
    isRetroArchRunning: () => running,
    keepBackups: 2,
    now: () => new Date(Date.UTC(2026, 10, 29, 12, 0, t++)),
  });
  return { tmp, cfg, w };
}

describe('RetroArchWriter', () => {
  it('changes only the given keys, keeps comments and mode, backs up, logs', () => {
    const { cfg, w } = setup();
    const out = w.updateCfg(cfg, { quit_on_close_content: '2', new_key: 'x' }, 'test');
    expect(out.map((e) => [e.key, e.old, e.new])).toEqual([
      ['quit_on_close_content', '0', '2'],
      ['new_key', null, 'x'],
    ]);
    expect(fs.readFileSync(cfg, 'utf8')).toBe('# keep me\nvideo_driver = "vulkan"\nquit_on_close_content = "2"\nnew_key = "x"\n');
    expect(fs.statSync(cfg).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(out[0]!.backup!, 'utf8')).toContain('quit_on_close_content = "0"');
    expect(w.readLog().map((e) => e.key)).toEqual(['new_key', 'quit_on_close_content']);
    expect(fs.readdirSync(path.dirname(cfg)).filter((f) => f.includes('.tmp'))).toEqual([]);
  });

  it('does nothing (no backup, no log) when values already match', () => {
    const { cfg, w } = setup();
    expect(w.updateCfg(cfg, { video_driver: 'vulkan' }, 'noop')).toEqual([]);
    expect(fs.existsSync(w.backupDir)).toBe(false);
    expect(w.readLog()).toEqual([]);
  });

  it('refuses while RetroArch runs', () => {
    const { cfg, w } = setup(true);
    expect(() => w.updateCfg(cfg, { a: 'b' }, 'x')).toThrow(RetroArchBusyError);
    expect(fs.readFileSync(cfg, 'utf8')).not.toContain('a = ');
  });

  it('rotates backups', () => {
    const { cfg, w } = setup();
    for (let i = 0; i < 4; i++) w.updateCfg(cfg, { n: String(i) }, 'rot');
    expect(fs.readdirSync(w.backupDir)).toHaveLength(2);
  });
});

describe('launchPrerequisites', () => {
  it('asks for CLI quit-on-close unless already on', () => {
    expect(launchPrerequisites({ quit_on_close_content: '0' }, { quitOnClose: true })).toEqual({ quit_on_close_content: '2' });
    expect(launchPrerequisites({}, { quitOnClose: true })).toEqual({ quit_on_close_content: '2' });
    expect(launchPrerequisites({ quit_on_close_content: '1' }, { quitOnClose: true })).toEqual({});
    expect(launchPrerequisites({ quit_on_close_content: '2' }, { quitOnClose: true })).toEqual({});
    expect(launchPrerequisites({ quit_on_close_content: '0' }, { quitOnClose: false })).toEqual({});
  });
});
