import type { ReactNode } from 'react';
import type { WorldSettingId } from '../../domain/settings';
import { useT } from '../i18n';
import type { AxisMode } from '../training/hud/axis';
import type { LayoutKind } from '../training/overlay-layouts';
import { Segmented } from '../ui/Segmented';
import { SettingRow } from '../ui/SettingRow';
import { Toggle } from '../ui/Toggle';
import { WORLD_CHOICES } from '../world/world-options';
import { layoutLabelKey } from './model';
import styles from './SetupScreen.module.css';

/*
 * The parts of the Sound and Screen sheets that are the same before and during a ride, so a choice
 * has one name and one look in both places.
 */

/** One topic of a sheet; a line parts it from the one above. */
export function SheetPart({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <section className={styles.part} data-testid={testId}>
      {children}
    </section>
  );
}

export function PartTitle({ children }: { children: ReactNode }) {
  return <h3 className={styles.label}>{children}</h3>;
}

export function LayoutChoice({
  value,
  layouts,
  onChange,
}: {
  value: LayoutKind;
  layouts: readonly LayoutKind[];
  onChange: (next: LayoutKind) => void;
}) {
  const t = useT();
  return (
    <>
      <PartTitle>{t('setup.layout')}</PartTitle>
      <div className={styles.layoutSeg}>
        <Segmented
          label={t('setup.layout')}
          value={value}
          options={layouts.map((l) => ({ value: l, label: t(layoutLabelKey(l)) }))}
          onChange={onChange}
        />
      </div>
    </>
  );
}

/** The block axis: the whole ride, or following it. */
export function AxisChoice({
  value,
  onChange,
}: {
  value: AxisMode;
  onChange: (next: AxisMode) => void;
}) {
  const t = useT();
  return (
    <div data-testid="part-axis">
      <PartTitle>{t('setup.axis')}</PartTitle>
      <Segmented
        label={t('setup.axis')}
        value={value}
        options={[
          { value: 'follow', label: t('setup.axisFollow') },
          { value: 'fixed', label: t('setup.axisWhole') },
        ]}
        onChange={onChange}
      />
    </div>
  );
}

export function WorldChoice({
  value,
  onChange,
}: {
  value: WorldSettingId;
  onChange: (next: WorldSettingId) => void;
}) {
  const t = useT();
  return (
    <div>
      <PartTitle>{t('setup.world')}</PartTitle>
      <Segmented
        label={t('setup.world')}
        value={value}
        options={WORLD_CHOICES.map((w) => ({ value: w.value, label: t(w.labelKey) }))}
        onChange={onChange}
      />
    </div>
  );
}

/** "Lite" of an Experience: the plain background instead of its scenes. */
export function LiteChoice({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const t = useT();
  return (
    <SettingRow topic={t('experience.lite')} help={t('experience.liteHint')}>
      <Toggle label={t('experience.lite')} checked={on} onChange={onChange} />
    </SettingRow>
  );
}

/** Beeps and on-screen cues. */
export function SignalsChoice({
  beeps,
  onBeeps,
  cues,
  onCues,
}: {
  beeps: boolean;
  onBeeps: (on: boolean) => void;
  cues: boolean;
  onCues: (on: boolean) => void;
}) {
  const t = useT();
  return (
    <>
      <SettingRow>
        <Toggle label={t('setup.beeps')} checked={beeps} onChange={onBeeps} />
      </SettingRow>
      <SettingRow topic={t('setup.coachCues')} help={t('setup.coachCuesHelp')}>
        <Toggle label={t('setup.coachCues')} checked={cues} onChange={onCues} />
      </SettingRow>
    </>
  );
}
