import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashLine } from '../brand';
import { useSettings } from '../data/useSettings';
import { useT, type MessageKey } from '../i18n';
import { Icon } from '../ui/Icon';
import { AboutSection } from './AboutSection';
import { DataSection } from './DataSection';
import { TestModeSection } from '../testmode/TestModeSection';
import { DiagnosticsSection } from './DiagnosticsSection';
import { EquipmentSection } from './EquipmentSection';
import { GeneralSection } from './GeneralSection';
import { MusicSection } from './MusicSection';
import { SaveProvider } from './save';
import { SoundSection } from './SoundSection';
import {
  DEFAULT_SETTINGS_TAB,
  SETTINGS_TABS,
  tabForSection,
  type SettingsBlockId,
  type SettingsTabId,
} from './tabs';
import { TrainingSection } from './TrainingSection';
import { ZonesSection } from './ZonesSection';
import styles from './Settings.module.css';

/**
 * One titled block of the settings screen. A rarely used one (`open` given) is collapsed: its
 * title is a button that opens it, and its body is only rendered when open (audit N-10).
 */
export function SettingsSection({
  id,
  titleKey,
  open,
  onToggle,
  children,
}: {
  id: string;
  titleKey: MessageKey;
  /** Undefined: always open. */
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const headingId = `settings-${id}-title`;
  const bodyId = `settings-${id}-body`;
  const collapsible = open !== undefined;
  return (
    <section
      id={`settings-section-${id}`}
      className={`${styles.section} ${collapsible && !open ? styles.sectionClosed : ''}`}
      aria-labelledby={headingId}
      data-testid={`settings-${id}`}
    >
      <h2 id={headingId} className={styles.sectionTitle}>
        {collapsible ? (
          <button
            type="button"
            className={styles.sectionToggle}
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={onToggle}
          >
            {t(titleKey)}
            <span className={styles.chevron}>
              <Icon name="chevron" size={22} />
            </span>
          </button>
        ) : (
          t(titleKey)
        )}
      </h2>
      {collapsible ? open && <div id={bodyId}>{children}</div> : children}
    </section>
  );
}

const BLOCKS: Record<
  SettingsBlockId,
  {
    titleKey: MessageKey;
    body: ReactNode;
    /** Rarely used: collapsed until opened (from its title or `?section=`). */
    rare?: true;
  }
> = {
  equipment: { titleKey: 'settings.equipment.title', body: <EquipmentSection /> },
  sound: { titleKey: 'settings.sound.title', body: <SoundSection /> },
  music: { titleKey: 'settings.music.title', body: <MusicSection /> },
  training: { titleKey: 'settings.training.title', body: <TrainingSection /> },
  zones: { titleKey: 'settings.zones.title', body: <ZonesSection />, rare: true },
  general: { titleKey: 'settings.general.title', body: <GeneralSection /> },
  data: { titleKey: 'settings.data.title', body: <DataSection /> },
  about: { titleKey: 'settings.about.title', body: <AboutSection /> },
  diagnostics: { titleKey: 'diagnostics.title', body: <DiagnosticsSection />, rare: true },
  testMode: { titleKey: 'testMode.settings.title', body: <TestModeSection />, rare: true },
};

/**
 * Route /settings: how the app works. A list of sections (beside the content on a PC, a row of
 * chips on a phone) and one section at a time; every control saves at once. `?section=` picks the
 * section: a tab id or the id of a block inside it (old links such as `equipment` or `zones`).
 */
export function SettingsScreen() {
  const t = useT();
  const { loaded } = useSettings();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('section');
  const tabId = tabForSection(wanted) ?? DEFAULT_SETTINGS_TAB;
  const tab = SETTINGS_TABS.find((x) => x.id === tabId) ?? SETTINGS_TABS[0]!;
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set(wanted ? [wanted] : []));
  // A new `?section=` (a link from another screen while this one is open) opens that block too:
  // adjusted while rendering, not in an effect.
  const [seenWanted, setSeenWanted] = useState(wanted);
  if (wanted !== seenWanted) {
    setSeenWanted(wanted);
    if (wanted && !opened.has(wanted)) setOpened(new Set(opened).add(wanted));
  }
  const toggle = (id: string): void =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  useEffect(() => {
    if (!loaded || !wanted || wanted === tabId) return;
    document.getElementById(`settings-section-${wanted}`)?.scrollIntoView?.({ block: 'start' });
  }, [loaded, wanted, tabId]);
  const choose = (id: SettingsTabId): void => {
    const next = new URLSearchParams(params);
    next.set('section', id);
    // Other one-shot parameters (e.g. `test=trainer`) belong to the section that asked for them.
    next.delete('test');
    setParams(next, { replace: true });
  };
  return (
    <div data-testid="settings-screen">
      <main className={styles.main}>
        <h1 className={styles.title}>{t('settings.title')}</h1>
        <p className={styles.lead} data-testid="settings-profile-hint">
          {t('settings.profileHintBefore')}{' '}
          <Link to="/profile" className={`${styles.link} ${styles.inText}`}>
            {t('settings.profileHintLink')}
          </Link>
          {t('settings.profileHintAfter')}
        </p>
        <DashLine />
        <div className={styles.layout}>
          <nav className={styles.nav} aria-label={t('settings.sections')}>
            <ul>
              {SETTINGS_TABS.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    data-testid={`settings-tab-${x.id}`}
                    className={`${styles.navItem} ${x.id === tabId ? styles.navOn : ''}`}
                    aria-current={x.id === tabId ? 'true' : undefined}
                    onClick={() => choose(x.id)}
                  >
                    {t(x.labelKey)}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <SaveProvider>
            <div className={styles.sections}>
              {!loaded && (
                <p role="status" className={styles.note}>
                  {t('common.loading')}
                </p>
              )}
              {loaded &&
                tab.blocks.map((id) => {
                  const block = BLOCKS[id];
                  return (
                    <SettingsSection
                      key={id}
                      id={id}
                      titleKey={block.titleKey}
                      {...(block.rare ? { open: opened.has(id), onToggle: () => toggle(id) } : {})}
                    >
                      {block.body}
                    </SettingsSection>
                  );
                })}
            </div>
          </SaveProvider>
        </div>
      </main>
    </div>
  );
}
