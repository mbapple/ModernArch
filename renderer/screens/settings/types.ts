import type { ReactNode } from 'react';
import type { MenuItem } from '../../components/Menu';
import type { Action, Collection, FrontendConfig, RetroArchSettings } from '../../../shared/types';

/** A settings page reference on the navigation stack. */
export type PageRef =
  | { kind: 'main' }
  | { kind: 'rows' }
  | { kind: 'row'; id: string }
  | { kind: 'addRow' }
  | { kind: 'addPlaylistRow' }
  | { kind: 'controls'; device: 'gamepad' | 'keyboard' }
  | { kind: 'capture'; device: 'gamepad' | 'keyboard'; action: Action }
  | { kind: 'appearance' }
  | { kind: 'library' }
  | { kind: 'launch' }
  | { kind: 'retroarch' }
  | { kind: 'advanced' }
  | { kind: 'advancedGroup'; group: string }
  | { kind: 'changes' }
  | { kind: 'confirm'; title: string; detail?: string; confirmLabel: string; onConfirm: () => void };

export interface Page {
  kicker: string;
  title: string;
  subtitle?: ReactNode;
  items: MenuItem[];
  initial?: string;
  empty?: ReactNode;
}

export interface SettingsCtx {
  config: FrontendConfig;
  save: (next: FrontendConfig) => void;
  push: (p: PageRef) => void;
  pop: () => void;
  notify: (m: string) => void;
  collections: Collection[];
  ra?: RetroArchSettings;
  setRa: (values: Record<string, string>) => void;
  about?: { version: string; retroarchRoot: string; configFile: string; stateDir: string };
  /** Opens the on-screen keyboard. */
  editText: (req: { title: string; initial?: string; placeholder?: string; onSubmit: (text: string) => void }) => void;
}
