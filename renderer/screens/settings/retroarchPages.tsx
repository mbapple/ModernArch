/** RetroArch settings pages. Every change goes through the main-process writer (backed up + logged). */
import type { MenuItem } from '../../components/Menu';
import { RA_SECTIONS, advancedGroups, raBool, stepValue, valueKind } from '../../../shared/settingsModel';
import { choice, ON_OFF } from './frontendPages';
import type { Page, SettingsCtx } from './types';

function busyNote(ctx: SettingsCtx): string | undefined {
  if (!ctx.ra) return 'Loading…';
  return ctx.ra.running ? 'RetroArch is running — changes are disabled until it exits' : undefined;
}

export function retroarchPage(ctx: SettingsCtx): Page {
  if (!ctx.ra) return { kicker: 'Settings · RetroArch', title: 'RetroArch', items: [], empty: 'Loading…' };
  const values = ctx.ra?.values ?? {};
  const locked = !ctx.ra || ctx.ra.running;
  const items: MenuItem[] = [];
  for (const section of RA_SECTIONS) {
    items.push({ id: `s-${section.title}`, label: section.title, section: true });
    for (const s of section.settings) {
      const item =
        s.type === 'bool'
          ? choice(s.key, s.label, ON_OFF, raBool(values[s.key], s.default), (v) => ctx.setRa({ [s.key]: v ? 'true' : 'false' }), s.detail)
          : choice(s.key, s.label, s.options, values[s.key] ?? s.default, (v) => ctx.setRa({ [s.key]: v }), s.detail);
      items.push(locked ? { ...item, disabled: true, onLeft: undefined, onRight: undefined, onSelect: undefined } : item);
    }
  }
  items.push({ id: 's-more', label: 'More', section: true });
  items.push({ id: 'advanced', label: 'Advanced: all settings', detail: 'Every on/off and number in retroarch.cfg', onSelect: () => ctx.push({ kind: 'advanced' }) });
  items.push({ id: 'changes', label: 'Change log', detail: 'What ModernArch changed, with revert', onSelect: () => ctx.push({ kind: 'changes' }) });
  return {
    kicker: 'Settings · RetroArch',
    title: 'RetroArch',
    subtitle: busyNote(ctx) ?? 'Writes to retroarch.cfg · every change is backed up and logged',
    items,
  };
}

export function advancedPage(ctx: SettingsCtx): Page {
  const groups = advancedGroups(ctx.ra?.values ?? {});
  return {
    kicker: 'Settings · RetroArch · Advanced',
    title: 'All settings',
    subtitle: busyNote(ctx) ?? 'Grouped by prefix',
    empty: 'Loading…',
    items: groups.map((g) => ({
      id: g.group,
      label: g.group,
      value: `${g.keys.length}`,
      onSelect: () => ctx.push({ kind: 'advancedGroup', group: g.group }),
    })),
  };
}

export function advancedGroupPage(ctx: SettingsCtx, group: string): Page {
  if (!ctx.ra) return { kicker: 'Settings · RetroArch · Advanced', title: group, items: [], empty: 'Loading…' };
  const values = ctx.ra?.values ?? {};
  const locked = !ctx.ra || ctx.ra.running;
  const keys = advancedGroups(values).find((g) => g.group === group)?.keys ?? [];
  const items: MenuItem[] = keys.map((k) => {
    const v = values[k]!;
    const kind = valueKind(v);
    const base: MenuItem = { id: k, label: k, value: v === '' ? '""' : v };
    if (locked) return { ...base, disabled: true };
    if (kind === 'text') {
      return { ...base, detail: 'A to edit', onSelect: () => ctx.editText({ title: k, initial: v, onSubmit: (t) => ctx.setRa({ [k]: t }) }) };
    }
    if (kind === 'bool') {
      const flip = () => ctx.setRa({ [k]: v === 'true' ? 'false' : 'true' });
      return { ...base, onSelect: flip, onLeft: flip, onRight: flip };
    }
    return {
      ...base,
      detail: 'Left/right to change',
      onLeft: () => ctx.setRa({ [k]: stepValue(v, -1) }),
      onRight: () => ctx.setRa({ [k]: stepValue(v, 1) }),
    };
  });
  return { kicker: 'Settings · RetroArch · Advanced', title: group, subtitle: busyNote(ctx), items };
}
