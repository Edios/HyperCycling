import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN_SETTINGS } from '../../domain/plan';
import type { SessionConfig } from '../../domain/settings';
import { totalDurationSec } from '../../domain/workout';
import { builtinWorkouts } from '../data/builtin';
import { supportsRiders } from '../training/overlay-layouts';
import {
  applyPlanSettings,
  buildConfig,
  effectiveHud,
  effectiveLayout,
  initialSelection,
  initialSetup,
  layoutOptions,
  parsePlanRef,
  pickPlayers,
  ridersAvailable,
  ridersHintKey,
} from './model';

describe('applyPlanSettings', () => {
  it('keeps every test workout at its natural length and difficulty', () => {
    const tests = builtinWorkouts.filter((w) => w.tags.includes('test'));
    expect(tests.map((w) => w.id)).toContain('ramp-test');
    for (const w of tests) {
      const out = applyPlanSettings(w, {
        ...DEFAULT_PLAN_SETTINGS,
        sessionMinutes: 30,
        difficulty: 5,
      });
      expect(totalDurationSec(out), w.id).toBe(totalDurationSec(w));
      expect(out, w.id).toEqual(w);
    }
  });
  it('still scales an ordinary scalable workout', () => {
    const w = builtinWorkouts.find((x) => x.scaling && !x.tags.includes('test'))!;
    const out = applyPlanSettings(w, { ...DEFAULT_PLAN_SETTINGS, sessionMinutes: 30 });
    expect(totalDurationSec(out)).toBeLessThan(totalDurationSec(w));
  });
});

const rider = (id: string, isMe = false) => ({ id, name: id, ftp: 200, ...(isMe ? { isMe } : {}) });

describe('initialSelection', () => {
  it('keeps the saved riders that still exist', () => {
    expect(initialSelection([rider('a'), rider('b')], ['b', 'gone'])).toEqual(['b']);
  });
  it('falls back to the me rider', () => {
    expect(initialSelection([rider('a'), rider('b', true)], [])).toEqual(['b']);
  });
  it('falls back to the only rider', () => {
    expect(initialSelection([rider('a')], undefined)).toEqual(['a']);
  });
  it('selects nobody when several riders and none is me', () => {
    expect(initialSelection([rider('a'), rider('b')], [])).toEqual([]);
  });
});

describe('ridersHintKey / ridersAvailable', () => {
  it('explains a Show riders switch that has no rider to show', () => {
    expect(ridersHintKey('classic', false)).toBe('setup.ridersHint.none');
    expect(ridersAvailable('classic', false)).toBe(false);
    expect(ridersHintKey('classic', true)).toBeUndefined();
  });
  it('every HUD v3 layout has room for the riders; only the retired Minimal had none', () => {
    for (const kind of ['classic', 'cockpit', 'column'] as const) {
      expect(ridersHintKey(kind, true)).toBeUndefined();
      expect(ridersAvailable(kind, true)).toBe(true);
    }
    expect(ridersHintKey('tunnelTime', true)).toBe('setup.ridersHint.noRoom');
  });
});

describe('with the new HUD (flag `tabliczka`)', () => {
  it('Focus has room for the riders; without the flag it does not', () => {
    expect(ridersAvailable('focus', true, true)).toBe(true);
    expect(ridersAvailable('focus', false, true)).toBe(false);
    expect(ridersHintKey('focus', true, true)).toBeUndefined();
    expect(ridersAvailable('focus', true)).toBe(supportsRiders('focus'));
  });
  it('a first ride opens in the World, a saved one stays where it was', () => {
    const defaults = { hyperrideWorld: 'neon-tunnel' as const };
    const first = initialSetup(undefined, defaults, false, 'hyperride');
    expect(first).toMatchObject({ background: 'hyperride', world: 'neon-tunnel' });
    expect(effectiveLayout(first.background, first.hud)).toBe('cockpit');
    expect(initialSetup(undefined, defaults, false).background).toBe('basic');
    const last = { hud: 'solo', background: 'basic', playerIds: [] } as unknown as SessionConfig;
    expect(initialSetup(last, defaults, false, 'hyperride').background).toBe('basic');
  });
});

describe('layoutOptions', () => {
  it('every background offers Classic, Cockpit, Column, Focus (review v3) and the bottom bar (H1)', () => {
    for (const bg of ['basic', 'hyperride', 'youtube'] as const) {
      expect(layoutOptions(bg).map((o) => o.value)).toEqual([
        'classic',
        'cockpit',
        'column',
        'focus',
        'bottom',
      ]);
    }
  });
});

describe('effectiveHud', () => {
  it('stores Classic on Basic as solo / players depending on the riders switch', () => {
    expect(effectiveHud('basic', undefined, false)).toBe('solo');
    expect(effectiveHud('basic', undefined, true)).toBe('players');
    expect(effectiveHud('basic', 'classic', true, false)).toBe('solo');
    expect(effectiveHud('basic', 'classic', false)).toBe('solo');
  });

  it('keeps every offered layout on every background, with or without riders', () => {
    for (const bg of ['basic', 'hyperride', 'youtube'] as const) {
      for (const hud of ['column', 'cockpit'] as const) {
        expect(effectiveHud(bg, hud, true)).toBe(hud);
        expect(effectiveHud(bg, hud, false)).toBe(hud);
      }
    }
  });

  it('stores Classic off Basic as classic, and the default layout follows the background', () => {
    expect(effectiveHud('hyperride', 'classic', false)).toBe('classic');
    expect(effectiveHud('youtube', 'classic', true)).toBe('classic');
    expect(effectiveHud('hyperride', undefined, false)).toBe('cockpit');
    expect(effectiveHud('youtube', undefined, false)).toBe('column');
  });

  it('a retired layout (Corners, Minimal) becomes the background default', () => {
    expect(effectiveHud('basic', 'immersive', false)).toBe('solo');
    expect(effectiveHud('hyperride', 'tunnelTime', false)).toBe('cockpit');
    expect(effectiveHud('youtube', 'immersive', false)).toBe('column');
  });
});

describe('buildConfig', () => {
  it('turns music off for a workout without cues but keeps the ids', () => {
    expect(
      buildConfig({ background: 'basic', hud: undefined, playerIds: ['a'], music: true }, false),
    ).toEqual({ background: 'basic', hud: 'players', playerIds: ['a'], music: false });
  });

  it('records a switched-off riders panel on an overlay layout', () => {
    const cfg = buildConfig(
      { background: 'hyperride', hud: 'column', playerIds: ['a'], music: false, showRiders: false },
      false,
    );
    expect(cfg).toMatchObject({ hud: 'column', showRiders: false });
  });
});

describe('parsePlanRef / pickPlayers', () => {
  it('reads an optional cycle and rejects a bad one', () => {
    expect(parsePlanRef(new URLSearchParams('plan=p&week=2&slot=progres&cycle=2'))).toEqual({
      planId: 'p',
      week: 2,
      slot: 'progres',
      cycle: 2,
    });
    expect(parsePlanRef(new URLSearchParams('plan=p&week=2&slot=progres&cycle=0'))).toBeUndefined();
  });

  it('needs plan, a positive integer week and a known slot', () => {
    expect(parsePlanRef(new URLSearchParams('plan=p&week=2&slot=progres'))).toEqual({
      planId: 'p',
      week: 2,
      slot: 'progres',
    });
    expect(parsePlanRef(new URLSearchParams('plan=p&week=0&slot=progres'))).toBeUndefined();
    expect(parsePlanRef(new URLSearchParams('plan=p&week=2&slot=x'))).toBeUndefined();
    expect(parsePlanRef(new URLSearchParams(''))).toBeUndefined();
  });

  it('keeps the order of the ids and drops unknown ones', () => {
    const a = { id: 'a', name: 'A', ftp: 100 };
    const b = { id: 'b', name: 'B', ftp: 100 };
    expect(pickPlayers([a, b], ['b', 'zzz', 'a'])).toEqual([b, a]);
  });
});

describe('initialSetup: what the screen opens with, from older saved rides', () => {
  const defaults = { hyperrideWorld: 'road' } as const;
  const ride = (over: Partial<SessionConfig>): SessionConfig => ({
    background: 'basic',
    hud: 'solo',
    playerIds: [],
    music: false,
    ...over,
  });

  it('a first visit: Plan and Freestyle open on Basic, music on, the saved default world', () => {
    expect(initialSetup(undefined, defaults, false)).toEqual({
      background: 'basic',
      hud: undefined,
      showRiders: false,
      music: true,
      world: 'road',
    });
  });

  it('Plan and Freestyle keep reading everything the last ride saved', () => {
    const last = ride({ background: 'youtube', hud: 'cockpit', showRiders: false, music: true });
    expect(initialSetup(last, defaults, false)).toEqual({
      background: 'youtube',
      hud: 'cockpit',
      showRiders: false,
      music: true,
      world: 'road',
    });
    // older rides have no showRiders: any layout but Solo meant riders on
    expect(initialSetup(ride({ hud: 'players' }), defaults, false).showRiders).toBe(true);
    expect(initialSetup(ride({ hud: 'solo' }), defaults, false).showRiders).toBe(false);
  });

  it('an Experience always opens on its scenes with music on, whatever was saved', () => {
    for (const last of [
      undefined,
      ride({}),
      ride({ background: 'youtube', youtubeUrl: 'https://youtu.be/x', music: false }),
      ride({ background: 'hyperride', hud: 'column', music: false }),
    ]) {
      const s = initialSetup(last, defaults, true);
      expect(s.background).toBe('hyperride');
      expect(s.world).toBe('scenes');
      expect(s.music).toBe(true);
    }
  });

  it('an Experience has no riders switch: the panel is on, a saved "off" is read but not obeyed', () => {
    expect(initialSetup(ride({ hud: 'solo', showRiders: false }), defaults, true).showRiders).toBe(
      true,
    );
    expect(initialSetup(undefined, defaults, true).showRiders).toBe(true);
  });

  it('an Experience keeps a saved overlay layout and drops one it does not offer (tiled Classic)', () => {
    expect(initialSetup(ride({ background: 'hyperride', hud: 'column' }), defaults, true).hud).toBe(
      'column',
    );
    // Solo / Players are the stored forms of the tiled Classic layout, which has no place there
    expect(initialSetup(ride({ hud: 'solo' }), defaults, true).hud).toBeUndefined();
    expect(initialSetup(ride({ hud: 'players' }), defaults, true).hud).toBeUndefined();
  });
});
