import { describe, expect, it } from 'vitest';
import { RetroArchCfg } from '../electron/retroarch/cfg';

const SAMPLE = `# comment line
video_driver = "vulkan"
audio_latency = 64
weird line without equals

input_player1_a = "x"
video_driver = "glcore"
`;

describe('RetroArchCfg', () => {
  it('round-trips unchanged text byte-for-byte', () => {
    expect(RetroArchCfg.parse(SAMPLE).serialize()).toBe(SAMPLE);
  });

  it('reads quoted and unquoted values; last occurrence wins', () => {
    const c = RetroArchCfg.parse(SAMPLE);
    expect(c.get('video_driver')).toBe('glcore');
    expect(c.get('audio_latency')).toBe('64');
    expect(c.get('missing')).toBeUndefined();
  });

  it('updates only the effective line and reports the change', () => {
    const c = RetroArchCfg.parse(SAMPLE);
    expect(c.set('video_driver', 'vulkan')).toEqual({ key: 'video_driver', old: 'glcore', new: 'vulkan' });
    const out = c.serialize();
    expect(out).toContain('video_driver = "vulkan"\naudio_latency');
    expect(out).toContain('input_player1_a = "x"\nvideo_driver = "vulkan"\n');
    expect(out).toContain('# comment line');
    expect(out).toContain('weird line without equals');
  });

  it('returns null for no-op sets and appends new keys', () => {
    const c = RetroArchCfg.parse(SAMPLE);
    expect(c.set('audio_latency', '64')).toBeNull();
    c.set('new_key', 'true');
    expect(c.serialize().endsWith('new_key = "true"\n')).toBe(true);
  });

  it('rejects values that cannot be represented', () => {
    expect(() => RetroArchCfg.parse('').set('a', 'b"c')).toThrow();
  });

  it('deletes all occurrences', () => {
    const c = RetroArchCfg.parse(SAMPLE);
    expect(c.delete('video_driver')?.old).toBe('glcore');
    expect(c.serialize()).not.toContain('video_driver');
  });
});
