import { describe, expect, it } from 'vitest';
import {
  bikeKindOf,
  bikeForWattsAnswer,
  bikeOf,
  bikePairsTrainer,
  bikePreset,
  bikeSettings,
  BIKE_KINDS,
  hasKnob,
  showsHands,
} from './bike';
import { DEFAULT_SETTINGS, type Equipment, type ResistanceMode } from './settings';

const eq = (showsWatts: boolean, showsCadence = true): Equipment => ({
  showsWatts,
  showsCadence,
  hideRpmTile: false,
});

describe('bike presets', () => {
  it('round-trips every kind through the settings it writes', () => {
    for (const kind of BIKE_KINDS) {
      const p = bikePreset(kind);
      expect(bikeKindOf(p.resistanceMode, { showsWatts: p.showsWatts })).toBe(kind);
    }
  });
  it('a knob bike is anything but a smart trainer', () => {
    expect(hasKnob('knob')).toBe(true);
    expect(hasKnob('knobPower')).toBe(true);
    expect(hasKnob('smart')).toBe(false);
  });
});

describe('bikeOf: stored settings, old and new, read as one bike', () => {
  const cases: [ResistanceMode | undefined, boolean, string][] = [
    ['knob', false, 'knob'],
    ['knob', true, 'knobPower'], // the old "Ramps: knob" with "Bike shows watts" on
    ['knobPower', true, 'knobPower'],
    ['knobPower', false, 'knobPower'],
    ['smart', true, 'smart'],
    ['smart', false, 'smart'],
    [undefined, true, 'smart'], // stored before stepped effort: smooth ramps, KnobPrompt asks
    [undefined, false, 'smart'],
  ];
  for (const [mode, watts, kind] of cases) {
    it(`${String(mode)} + watts ${watts} -> ${kind}`, () => {
      const s = { equipment: eq(watts), ...(mode ? { resistanceMode: mode } : {}) };
      expect(bikeOf(s)).toBe(kind);
    });
  }
  it('a fresh profile is a plain knob bike', () => {
    expect(bikeOf(DEFAULT_SETTINGS)).toBe('knob');
  });
});

describe('bikeSettings: one bike writes every field at once', () => {
  it('knob: no watts, knob ramps, cadence as answered, other fields kept', () => {
    const out = bikeSettings('knob', { ...eq(true), hideRpmTile: true }, false);
    expect(out).toEqual({
      resistanceMode: 'knob',
      equipment: { showsWatts: false, showsCadence: false, hideRpmTile: true },
    });
  });
  it('knob + power meter: watts on, cadence as answered', () => {
    expect(bikeSettings('knobPower', eq(false), true)).toEqual({
      resistanceMode: 'knobPower',
      equipment: { showsWatts: true, showsCadence: true, hideRpmTile: false },
    });
  });
  it('smart trainer: watts and cadence always on', () => {
    expect(bikeSettings('smart', eq(false, false), false).equipment).toMatchObject({
      showsWatts: true,
      showsCadence: true,
    });
  });
  it('every kind reads back as itself (no contradictory mix can be written)', () => {
    for (const kind of BIKE_KINDS) {
      for (const cadence of [true, false]) {
        expect(bikeOf(bikeSettings(kind, eq(true), cadence))).toBe(kind);
        expect(bikeOf(bikeSettings(kind, eq(false), cadence))).toBe(kind);
      }
    }
  });
  it('only a plain knob bike is never offered a trainer', () => {
    expect(BIKE_KINDS.filter((k) => !bikePairsTrainer(k))).toEqual(['knob']);
  });
});

describe('bikeForWattsAnswer: no plan path leaves a mixed bike', () => {
  it('a bike that measures power keeps itself; a knob bike that measures becomes knob + meter', () => {
    expect(bikeForWattsAnswer('smart', true)).toBe('smart');
    expect(bikeForWattsAnswer('knobPower', true)).toBe('knobPower');
    expect(bikeForWattsAnswer('knob', true)).toBe('knobPower');
    expect(bikeForWattsAnswer('knob', false)).toBe('knob');
  });
  it('every kind x answer writes a bike that reads back as itself with the asked watts', () => {
    for (const kind of BIKE_KINDS) {
      for (const watts of [true, false]) {
        const next = bikeForWattsAnswer(kind, watts);
        const written = bikeSettings(next, eq(!watts), true);
        expect(bikeOf(written)).toBe(next);
        expect(written.equipment.showsWatts).toBe(watts);
      }
    }
  });
});

describe('showsHands', () => {
  const knob = { ...DEFAULT_SETTINGS, resistanceMode: 'knob' as const };
  it('on a bike with a knob, without a trainer in charge, unless turned off', () => {
    expect(showsHands(knob, false)).toBe(true);
    expect(showsHands({ ...knob, resistanceMode: 'knobPower' }, false)).toBe(true);
    expect(showsHands(knob, true)).toBe(false);
    expect(showsHands({ ...knob, resistanceMode: 'smart' }, false)).toBe(false);
    expect(showsHands({ ...knob, handHints: false }, false)).toBe(false);
  });
});
