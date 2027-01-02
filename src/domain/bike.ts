import {
  resolveResistanceMode,
  type Equipment,
  type ResistanceMode,
  type Settings,
} from './settings';

/** What the rider sits on; the setup step maps it onto the existing equipment settings. */
export const BIKE_KINDS = ['knob', 'knobPower', 'smart'] as const;
export type BikeKind = (typeof BIKE_KINDS)[number];

export interface BikePreset {
  resistanceMode: ResistanceMode;
  showsWatts: boolean;
}

/** Manual knob: no watts. Spin bike with a meter: knob + power hint. Smart trainer: smooth ramps. */
export function bikePreset(kind: BikeKind): BikePreset {
  switch (kind) {
    case 'knob':
      return { resistanceMode: 'knob', showsWatts: false };
    case 'knobPower':
      return { resistanceMode: 'knobPower', showsWatts: true };
    case 'smart':
      return { resistanceMode: 'smart', showsWatts: true };
  }
}

/** Inverse of {@link bikePreset} for showing the current choice; knob without a mode reads as smart. */
export function bikeKindOf(mode: ResistanceMode, eq: Pick<Equipment, 'showsWatts'>): BikeKind {
  if (mode === 'smart') return 'smart';
  if (mode === 'knobPower') return 'knobPower';
  return eq.showsWatts ? 'knobPower' : 'knob';
}

/**
 * Whether the bike counts as one that shows watts: the switch in Settings, or a Bluetooth trainer
 * that is connected (it measures power whatever the switch says). One answer for the setup and
 * the whole ride, so a fresh profile with a trainer rides in trainer mode.
 */
export function bikeShowsWatts(
  eq: Pick<Equipment, 'showsWatts'>,
  trainerPresent: boolean,
): boolean {
  return eq.showsWatts || trainerPresent;
}

/**
 * Whether a ride shows where the hands go: on a stationary bike (one with a knob, and no trainer
 * that holds the load), unless the rider turned the hints off.
 */
export function showsHands(
  s: Pick<Settings, 'resistanceMode' | 'equipment' | 'handHints'>,
  trainerMode: boolean,
): boolean {
  return s.handHints !== false && !trainerMode && hasKnob(bikeOf(s));
}

/** Whether this bike has a manual resistance knob (no per-rider calibration; effort is 1-10). */
export function hasKnob(kind: BikeKind): boolean {
  return kind !== 'smart';
}

/**
 * The bike a stored profile rides: the one source of truth the UI shows and edits. Read from the
 * stored mode and watts switch, so settings saved before the bike card keep working unchanged
 * (a knob saved with watts reads as knob + power meter; no mode at all stays a smart trainer,
 * which the one-time KnobPrompt asks about).
 */
export function bikeOf(s: Pick<Settings, 'resistanceMode' | 'equipment'>): BikeKind {
  return bikeKindOf(resolveResistanceMode(s), s.equipment);
}

/**
 * The settings one bike writes, all at once, so no contradictory mix can be stored. The kind sets
 * the ramps and the watts; cadence is the rider's answer for a knob bike (a smart trainer always
 * reports it). Other equipment fields (the hidden cadence tile) are kept.
 */
export function bikeSettings(
  kind: BikeKind,
  equipment: Equipment,
  showsCadence: boolean,
): Pick<Settings, 'resistanceMode' | 'equipment'> {
  const preset = bikePreset(kind);
  return {
    resistanceMode: preset.resistanceMode,
    equipment: {
      ...equipment,
      showsWatts: preset.showsWatts,
      showsCadence: kind === 'smart' ? true : showsCadence,
    },
  };
}

/**
 * Whether the bike can pair a Bluetooth trainer or power meter (and run the trainer test). A
 * plain knob bike measures nothing, so it is never offered "Connect trainer".
 */
export function bikePairsTrainer(kind: BikeKind): boolean {
  return kind !== 'knob';
}

/**
 * The bike after a "does it measure watts?" answer from a plan path (wizard or plan detail): a
 * bike that measures power stays as it is, a plain knob bike that does becomes knob + power
 * meter, and "no watts" is a plain knob bike. Written with {@link bikeSettings}, never as a loose
 * watts switch, so a plan path cannot leave a mixed bike behind.
 */
export function bikeForWattsAnswer(kind: BikeKind, measuresWatts: boolean): BikeKind {
  if (!measuresWatts) return 'knob';
  return kind === 'knob' ? 'knobPower' : kind;
}
