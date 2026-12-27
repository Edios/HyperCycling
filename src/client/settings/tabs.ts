import type { MessageKey } from '../i18n';
import type { IconName } from '../ui/Icon';

/** The Settings groups, in menu order. */
export type SettingsTabId = 'profile' | 'devices' | 'sound' | 'screen' | 'app';

/** A titled block inside a group; its id is the `settings-<id>` test id and a `?section=` value. */
export type SettingsBlockId =
  | 'myData'
  | 'zones'
  | 'equipment'
  | 'sound'
  | 'voice'
  | 'music'
  | 'musicAdvanced'
  | 'training'
  | 'world'
  | 'general'
  | 'data'
  | 'about'
  | 'diagnostics'
  | 'testMode';

export interface SettingsTab {
  id: SettingsTabId;
  labelKey: MessageKey;
  hintKey: MessageKey;
  icon: IconName;
  /** The blocks by column: side by side on a wide screen, one under another on a phone. */
  columns: readonly (readonly SettingsBlockId[])[];
}

export const SETTINGS_TABS: readonly SettingsTab[] = [
  {
    id: 'profile',
    labelKey: 'settings.nav.profile',
    hintKey: 'settings.navHint.profile',
    icon: 'profile',
    columns: [['myData'], ['zones']],
  },
  {
    id: 'devices',
    labelKey: 'settings.nav.devices',
    hintKey: 'settings.navHint.devices',
    icon: 'bike',
    columns: [['equipment']],
  },
  {
    id: 'sound',
    labelKey: 'settings.nav.sound',
    hintKey: 'settings.navHint.sound',
    icon: 'music',
    columns: [['sound', 'voice', 'music'], ['musicAdvanced']],
  },
  {
    id: 'screen',
    labelKey: 'settings.nav.screen',
    hintKey: 'settings.navHint.screen',
    icon: 'layout',
    columns: [['training'], ['world']],
  },
  {
    id: 'app',
    labelKey: 'settings.nav.app',
    hintKey: 'settings.navHint.app',
    icon: 'settings',
    columns: [
      ['general', 'data'],
      ['about', 'diagnostics', 'testMode'],
    ],
  },
];

/** The group a wide screen shows when the link names none (a phone starts with all closed). */
export const DEFAULT_SETTINGS_TAB: SettingsTabId = 'sound';

/**
 * The group a `?section=` value opens: a group id, or the id of a block inside a group (older
 * links such as `?section=equipment`, `zones`, `general` or `data`).
 */
export function tabForSection(section: string | null | undefined): SettingsTabId | undefined {
  if (!section) return undefined;
  const tab = SETTINGS_TABS.find(
    (t) => t.id === section || (t.columns.flat() as readonly string[]).includes(section),
  );
  return tab?.id;
}
