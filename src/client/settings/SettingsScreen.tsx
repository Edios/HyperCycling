import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSettings } from '../data/useSettings';
import { useT, type MessageKey } from '../i18n';
import { useMediaQuery } from '../training/useMediaQuery';
import { Icon } from '../ui/Icon';
import { AboutSection } from './AboutSection';
import { DataSection } from './DataSection';
import { TestModeSection } from '../testmode/TestModeSection';
import { DiagnosticsSection } from './DiagnosticsSection';
import { EquipmentSection } from './EquipmentSection';
import { GeneralSection } from './GeneralSection';
import { MusicAdvancedSection } from './MusicAdvancedSection';
import { MusicSection } from './MusicSection';
import { MyDataSection } from './MyDataSection';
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
import { VoiceSection } from './VoiceSection';
import { WorldSection } from './WorldSection';
import { ZonesSection } from './ZonesSection';
import styles from './Settings.module.css';

/** From this width the groups stand on the left and the open one beside them (as in the CSS). */
const WIDE_QUERY = '(min-width: 800px)';

interface Block {
  titleKey: MessageKey;
  body: ReactNode;
  /** Rarely used: collapsed until opened (from its title or `?section=`). */
  rare?: true;
  /** The body brings its own headings: no title above it, only a name for a screen reader. */
  untitled?: true;
}

const BLOCKS: Record<SettingsBlockId, Block> = {
  myData: { titleKey: 'settings.myData.title', body: <MyDataSection /> },
  zones: { titleKey: 'settings.zones.title', body: <ZonesSection /> },
  equipment: { titleKey: 'settings.equipment.title', body: <EquipmentSection />, untitled: true },
  sound: { titleKey: 'settings.sound.title', body: <SoundSection /> },
  voice: { titleKey: 'settings.training.voice.title', body: <VoiceSection /> },
  music: { titleKey: 'settings.music.title', body: <MusicSection /> },
  musicAdvanced: { titleKey: 'settings.music.advancedTitle', body: <MusicAdvancedSection /> },
  training: { titleKey: 'settings.training.title', body: <TrainingSection /> },
  world: { titleKey: 'settings.training.worldTitle', body: <WorldSection /> },
  general: { titleKey: 'settings.general.title', body: <GeneralSection /> },
  data: { titleKey: 'settings.data.title', body: <DataSection /> },
  about: { titleKey: 'settings.about.title', body: <AboutSection /> },
  diagnostics: { titleKey: 'diagnostics.title', body: <DiagnosticsSection />, rare: true },
  testMode: { titleKey: 'testMode.settings.title', body: <TestModeSection />, rare: true },
};

/** One titled block of a group. A rarely used one is collapsed and renders its body once open. */
function SettingsBlock({
  id,
  open,
  onToggle,
}: {
  id: SettingsBlockId;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useT();
  const block = BLOCKS[id];
  const headingId = `settings-${id}-title`;
  const bodyId = `settings-${id}-body`;
  return (
    <section
      id={`settings-section-${id}`}
      className={styles.section}
      data-testid={`settings-${id}`}
      {...(block.untitled ? { 'aria-label': t(block.titleKey) } : { 'aria-labelledby': headingId })}
    >
      {!block.untitled && (
        <h3 id={headingId} className={styles.sectionTitle}>
          {block.rare ? (
            <button
              type="button"
              className={styles.sectionToggle}
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={onToggle}
            >
              {t(block.titleKey)}
              <span className={styles.chevron}>
                <Icon name="chevron" size={22} />
              </span>
            </button>
          ) : (
            t(block.titleKey)
          )}
        </h3>
      )}
      {block.rare ? <div id={bodyId}>{open && block.body}</div> : block.body}
    </section>
  );
}

/**
 * Route /settings: every setting in five groups. On a phone the groups open and close in place; on
 * a wide screen they stand on the left and one is open beside them. Every control saves at once.
 * `?section=` opens a group, or the group holding a block (links such as `equipment` or `zones`).
 */
export function SettingsScreen() {
  const t = useT();
  const { loaded } = useSettings();
  const wide = useMediaQuery(WIDE_QUERY);
  const [params, setParams] = useSearchParams();
  const wanted = params.get('section');
  const wantedTab = tabForSection(wanted);
  const [openTabs, setOpenTabs] = useState<ReadonlySet<SettingsTabId>>(
    () => new Set(wantedTab ? [wantedTab] : []),
  );
  const [openBlocks, setOpenBlocks] = useState<ReadonlySet<string>>(
    () => new Set(wanted ? [wanted] : []),
  );
  // A new `?section=` (a link from another screen while this one is open) opens its place too:
  // adjusted while rendering, not in an effect.
  const [seenWanted, setSeenWanted] = useState(wanted);
  if (wanted !== seenWanted) {
    setSeenWanted(wanted);
    if (wanted) setOpenBlocks(new Set(openBlocks).add(wanted));
    if (wantedTab) setOpenTabs(new Set(openTabs).add(wantedTab));
  }
  useEffect(() => {
    if (!loaded || !wanted || wanted === wantedTab) return;
    document.getElementById(`settings-section-${wanted}`)?.scrollIntoView?.({ block: 'start' });
  }, [loaded, wanted, wantedTab]);

  const isOpen = (id: SettingsTabId): boolean =>
    wide ? id === (wantedTab ?? DEFAULT_SETTINGS_TAB) : openTabs.has(id);
  const choose = (id: SettingsTabId): void => {
    const closing = !wide && openTabs.has(id);
    if (wide && isOpen(id)) return; // one group is always open there
    const tabs = new Set(openTabs);
    if (closing) tabs.delete(id);
    else tabs.add(id);
    setOpenTabs(tabs);
    const next = new URLSearchParams(params);
    if (!closing) next.set('section', id);
    else if (wantedTab === id) next.delete('section');
    // Other one-shot parameters (e.g. `test=trainer`) belong to the section that asked for them.
    next.delete('test');
    setParams(next, { replace: true });
  };
  const toggleBlock = (id: string): void =>
    setOpenBlocks((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div data-testid="settings-screen">
      <main className={styles.main}>
        <h1 className={styles.title}>{t('settings.title')}</h1>
        <SaveProvider>
          <div className={styles.groups}>
            {SETTINGS_TABS.map((tab) => {
              const open = isOpen(tab.id);
              const headId = `settings-group-${tab.id}`;
              const bodyId = `${headId}-body`;
              return (
                <div key={tab.id} className={`${styles.group} ${open ? styles.groupOn : ''}`}>
                  <h2 className={styles.groupHead}>
                    <button
                      type="button"
                      id={headId}
                      data-testid={`settings-tab-${tab.id}`}
                      className={styles.groupButton}
                      aria-expanded={open}
                      aria-controls={bodyId}
                      onClick={() => choose(tab.id)}
                    >
                      <Icon name={tab.icon} size={26} />
                      <span className={styles.groupText}>
                        <span id={`${headId}-name`} className={styles.groupName}>
                          {t(tab.labelKey)}
                        </span>{' '}
                        <span className={styles.groupHint}>{t(tab.hintKey)}</span>
                      </span>
                      <span className={`${styles.chevron} ${styles.groupChevron}`}>
                        <Icon name="chevron" size={22} />
                      </span>
                    </button>
                  </h2>
                  <div
                    id={bodyId}
                    role="group"
                    aria-labelledby={`${headId}-name`}
                    className={styles.groupBody}
                    hidden={!open}
                  >
                    {open && !loaded && (
                      <p role="status" className={styles.note}>
                        {t('common.loading')}
                      </p>
                    )}
                    {open &&
                      loaded &&
                      tab.columns.map((blocks) => (
                        <div key={blocks[0]} className={styles.column}>
                          {blocks.map((id) => (
                            <SettingsBlock
                              key={id}
                              id={id}
                              open={openBlocks.has(id)}
                              onToggle={() => toggleBlock(id)}
                            />
                          ))}
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </SaveProvider>
      </main>
    </div>
  );
}
