import type { CSSProperties } from 'react';
import type { CoachCue } from '../../../domain/coach';
import type { Finisher } from '../../../domain/finisher';
import { useT, type MessageKey } from '../../i18n';
import { translateContentText } from '../content-text';
import styles from './CoachOverlay.module.css';

export interface CoachOverlayProps {
  cue: CoachCue | null;
  /** Changing key replays the animation, even for an identical cue. */
  cueKey: number;
  color: string;
  reducedMotion?: boolean;
  /**
   * The new HUD: what the cue says now, null once its time is over (the ride's clock decides, see
   * `v4/cue.ts`). Left out, the cue fades by itself after 2.5 s.
   */
  now?: CoachCue | null;
}

const SIMPLE_KEYS: Record<
  'attack' | 'standUp' | 'sitDown' | 'cadenceUp' | 'cadenceDown',
  MessageKey
> = {
  attack: 'coach.attack',
  standUp: 'coach.standUp',
  sitDown: 'coach.sitDown',
  cadenceUp: 'coach.cadenceUp',
  cadenceDown: 'coach.cadenceDown',
};

type ResistanceCue = Extract<CoachCue, { kind: 'addResistance' | 'reduceResistance' }>;

function resistanceText(cue: ResistanceCue, t: ReturnType<typeof useT>): string {
  const base = t(cue.kind === 'addResistance' ? 'coach.addResistance' : 'coach.reduceResistance', {
    s: cue.inSec,
    effort: cue.effort,
  });
  return cue.rpm === undefined ? base : `${base}, ${cue.rpm} ${t('training.rpm')}`;
}

const PRE_KEYS: Record<Extract<CoachCue, { kind: 'pre' }>['change'], MessageKey> = {
  attack: 'coach.preAttack',
  standUp: 'coach.preStandUp',
  sitDown: 'coach.preSitDown',
  cadenceUp: 'coach.preCadenceUp',
  cadenceDown: 'coach.preCadenceDown',
};

const FINISHER_KEYS: Record<Finisher, MessageKey> = { tabata: 'coach.preTabata' };

function cueText(cue: CoachCue, t: ReturnType<typeof useT>): string {
  switch (cue.kind) {
    case 'custom':
      return translateContentText(cue.text, 'cue');
    case 'cadence':
      return t('training.cadenceCue', { rpm: cue.rpm });
    case 'addResistance':
    case 'reduceResistance':
      return resistanceText(cue, t);
    case 'pre':
      return t(PRE_KEYS[cue.change], { s: cue.inSec });
    case 'preCadence':
      return t('coach.preCadence', { s: cue.inSec, rpm: cue.rpm });
    case 'preFinisher':
      return t(FINISHER_KEYS[cue.finisher]);
    case 'closing':
      return t(cue.after === 'position' ? 'coach.closingPosition' : 'coach.closingEffort');
    case 'silenceAhead':
      return t('coach.silenceAhead', { s: cue.inSec, q: cue.quietSec });
    default:
      return t(SIMPLE_KEYS[cue.kind]);
  }
}

export function CoachOverlay({
  cue,
  cueKey,
  color,
  reducedMotion = false,
  now,
}: CoachOverlayProps) {
  const t = useT();
  const text = cue ? cueText(cue, t) : '';
  const plate = now === undefined ? cue : now;
  const motion = now === undefined ? styles.animated : styles.entering;
  const style: CSSProperties & Record<'--c', string> = { '--c': color };
  return (
    <>
      {/* What a screen reader announces; the oversized visual below is decoration for it. */}
      <div data-testid="coach-live" aria-live="polite" aria-atomic="true" className="sr-only">
        {cue && <span key={cueKey}>{text}</span>}
      </div>
      {plate && (
        <div
          key={cueKey}
          data-testid="coach-overlay"
          data-animated={!reducedMotion}
          aria-hidden="true"
          className={`${styles.root} ${reducedMotion ? '' : motion}`}
          style={style}
        >
          {now === undefined ? text : cueText(plate, t)}
        </div>
      )}
    </>
  );
}
