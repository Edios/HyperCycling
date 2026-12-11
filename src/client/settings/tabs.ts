import type { MessageKey } from '../i18n';

/** The Settings tabs, in menu order: how the app works (who you are lives in the Profile). */
export type SettingsTabId = 'devices' | 'sound' | 'screen' | 'general' | 'data' | 'about';

/** A titled block inside a tab; its id keeps the `settings-<id>` test id and old `?section=` links. */
export type SettingsBlockId =
  | 'equipment'
  | 'sound'
  | 'music'
  | 'training'
  | 'zones'
  | 'general'
  | 'data'
  | 'about'
  | 'diagnostics'
  | 'testMode';

export interface SettingsTab {
  id: SettingsTabId;
  labelKey: MessageKey;
  blocks: readonly SettingsBlockId[];
}

export const SETTINGS_TABS: readonly SettingsTab[] = [
  { id: 'devices', labelKey: 'settings.nav.devices', blocks: ['equipment'] },
  { id: 'sound', labelKey: 'settings.nav.sound', blocks: ['sound', 'music'] },
  { id: 'screen', labelKey: 'settings.nav.screen', blocks: ['training', 'zones'] },
  { id: 'general', labelKey: 'settings.nav.general', blocks: ['general'] },
  { id: 'data', labelKey: 'settings.nav.data', blocks: ['data'] },
  { id: 'about', labelKey: 'settings.nav.about', blocks: ['about', 'diagnostics', 'testMode'] },
];

export const DEFAULT_SETTINGS_TAB: SettingsTabId = 'devices';

/**
 * The tab a `?section=` value opens: a tab id, or the id of a block inside a tab (the section ids
 * of the single-page settings, still used by links such as `?section=equipment` or `zones`).
 */
export function tabForSection(section: string | null | undefined): SettingsTabId | undefined {
  if (!section) return undefined;
  const tab = SETTINGS_TABS.find(
    (t) => t.id === section || (t.blocks as readonly string[]).includes(section),
  );
  return tab?.id;
}
