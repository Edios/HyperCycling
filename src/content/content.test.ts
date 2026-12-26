import { DESERT_LOOKS } from '../domain/desert-world';
import { describe, expect, it } from 'vitest';
import { en } from '../client/i18n/en';
import { pl } from '../client/i18n/pl';
import { builtinExperiences, builtinPlans, builtinWorkouts } from '../client/data/builtin';
import { experienceProblems, experienceText } from '../domain/experience';
import { THEMES } from '../client/world/worlds/scenes-themes';
import {
  EASY_RIDE_ID,
  nextSession,
  planProgressSchemaFor,
  planSchema,
  weeklyLoad,
  weekStatus,
  workoutOf,
  type Plan,
} from '../domain/plan';
import { scaleForPlan, scaleWorkout } from '../domain/scale';
import { flattenWorkout } from '../domain/segments';
import { matchBpm } from '../domain/bpm-match';
import { doseWarnings, type DoseCode } from '../domain/dose-rules';
import { totalDurationSec, workoutSchema, type SongSlot, type Workout } from '../domain/workout';

const workoutFiles = import.meta.glob<unknown>('./workouts/*.json', {
  eager: true,
  import: 'default',
});

const ALLOWED_TAGS = new Set([
  'endurance',
  'tempo',
  'sweetspot',
  'threshold',
  'vo2',
  'hiit',
  'sprint',
  'climb',
  'cadence',
  'cadence-coach',
  'test',
  'music',
  'recovery',
]);

/** Classic training repertoire: category -> workouts (explicit ids, or every workout with a tag). */
const CATEGORY: Record<string, { ids: string[] } | { tag: string }> = {
  'pyramids and ladders': {
    ids: [
      'pyramid-classic',
      'pyramid-reverse',
      'pyramid-sweet-spot',
      'ladder-up',
      'ladder-down',
      'ladder-1-2-3',
    ],
  },
  'threshold blocks': {
    ids: [
      'two-by-twenty',
      'threshold-30-steady',
      'threshold-2x15',
      'threshold-3x10',
      'four-eights',
    ],
  },
  'over-unders and criss-cross': {
    ids: [
      'over-under-classic',
      'first-over-unders',
      'over-unders-2-1',
      'criss-cross-threshold',
      'criss-cross-sweet-spot',
      'criss-cross-vo2',
    ],
  },
  'sweet spot': { tag: 'sweetspot' },
  tempo: { tag: 'tempo' },
  'long VO2 intervals': {
    ids: ['four-fours', 'vo2-5x3', 'short-threes', 'vo2-3x5', 'vo2-ramp'],
  },
  'short intervals (30-30, 30-15, 40-20, Tabata)': {
    ids: [
      'thirty-fifteen',
      'thirty-fifteen-2x10',
      'tabata-20-10',
      'forty-twenty',
      'billat-30-30',
      'gibala-10x1',
      'micro-fifteen-fifteen',
    ],
  },
  'FTP tests': { ids: ['ramp-test', 'ftp-test-20', 'ftp-test-2x8'] },
  'hill repeats': {
    ids: [
      'hill-repeats-seated',
      'hill-repeats-standing',
      'hill-long-20',
      'hill-surges',
      'standing-climbs',
    ],
  },
  'low-cadence strength': {
    ids: ['leg-strength', 'low-cadence-4x6', 'big-gear-ladder', 'torque-surges'],
  },
  'cadence drills': {
    ids: ['spin-ups-classic', 'high-cadence-endurance', 'high-cadence-drills', 'cadence-warmup'],
  },
  'sprint sets': {
    ids: [
      'sprints-6x15',
      'sprints-standing-starts',
      'sprint-steps',
      'sprint-ladder',
      'saddle-attack',
    ],
  },
  recovery: { tag: 'recovery' },
  'long zone 2': { ids: ['easy-ride-60', 'zone2-60', 'zone2-cadence-60', 'zone2-75'] },
  'music class': { tag: 'music' },
  'long mixed': {
    ids: [
      'mixed-surges-60',
      'rolling-ramps',
      'endurance-bursts',
      'sweet-spot-and-attacks',
      'staircase',
      'waves',
    ],
  },
};

/** Coach cue tokens of the Neon Grid class (PL/EN text in the dictionaries). */
const NEON_GRID_CUES = [
  'ngEnter',
  'ngAddRpm90',
  'ngPickup',
  'ngMakeHill',
  'ngOneMore',
  'ngOneOff',
  'ngFlatSame',
  'ngOnGo',
  'ngOnAddStep',
  'ngOffStep',
  'ngTakeTwoOff',
  'ngBackToRhythm',
  'ngAddSeated',
  'ngStandHands3',
  'ngSitKeep',
  'ngPyramid',
  'ngLongest',
  'ngTakeItOff',
  'ngSummitClose',
  'ngSummit',
  'ngStandLast',
  'ngEaseOff',
  'ngSprint15',
  'ngAddChorus',
  'ngReady',
  'ngLastSprint',
  'ngBreathe2',
  'ngWindDown',
  'ngSilence',
  'ngWelcome',
  'ngFlatRoad',
];

/** The song slot that covers a block id (top-level or a repeat child). */
function slotOfBlock(w: Workout, id: string): SongSlot | undefined {
  const top = w.blocks.map((b) => b.id);
  const owner = w.blocks.find(
    (b) => b.id === id || (b.kind === 'repeat' && b.blocks.some((c) => c.id === id)),
  );
  const at = owner ? top.indexOf(owner.id) : -1;
  return w.songs?.find(
    (song) => at >= top.indexOf(song.firstBlockId) && at <= top.indexOf(song.lastBlockId),
  );
}

const byId = new Map(builtinWorkouts.map((w) => [w.id, w]));
const get = (id: string): Workout => {
  const w = byId.get(id);
  if (!w) throw new Error(`missing workout ${id}`);
  return w;
};

/** The hand-made demo workout predates the content design and is exempt from tag/length rules. */
const isLibrary = (w: Workout): boolean => w.id !== 'demo-mixed';

// Duration windows (seconds) for sessions that sit in plans. Default: a 45-minute session.
const DEFAULT_RANGE: [number, number] = [2400, 3000];
const QUICK_BOOST_RANGE: [number, number] = [1500, 2400];
/** Explicit exceptions to the default 45-minute window. */
const DURATION_EXCEPTIONS: Record<string, [number, number]> = {
  // Ramp test: warm-up + 25 one-minute steps + cool-down, a measurement and not a 45 minute session.
  'ramp-test': [2000, 2400],
  // 20-minute FTP test: warm-up with a hard opener, long rest, 20 min effort and cool-down.
  // Tests are never scaled to the session length, so they get their own window.
  'ftp-test-20': [3000, 3300],
  // Easy skill and recovery rides: short as authored, the plan stretches them to its length.
  'cadence-wave': [1500, 2400],
  'recovery-30': [1500, 2400],
  // Design: "Tempo z kadencją ... (35 min)".
  'tempo-cadence-3x6': [2000, 2300],
  // Seiler 4 x 8 format is a 55 minute session by design.
  'four-eights': [2400, 3300],
  'four-eights-102': [2400, 3300],
};

/** Minutes at or above 85 % FTP (segment mean), the same definition as weeklyLoad. */
function hardMinutes(w: Workout): number {
  let sec = 0;
  for (const seg of flattenWorkout(w)) {
    if ((seg.ftpPctStart + seg.ftpPctEnd) / 2 >= 85) sec += seg.durationSec;
  }
  return sec / 60;
}

/** Hard minutes plus minutes in the 80-85 % band at half weight. */
function weightedMinutes(w: Workout): number {
  let sec = 0;
  for (const seg of flattenWorkout(w)) {
    const mean = (seg.ftpPctStart + seg.ftpPctEnd) / 2;
    if (mean >= 85) sec += seg.durationSec;
    else if (mean >= 80) sec += seg.durationSec / 2;
  }
  return sec / 60;
}

const weekWorkouts = (plan: Plan, i: number): Workout[] =>
  (plan.weeks[i]?.sessions ?? []).map((x) => get(x.workoutId));
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

function sessionIds(plan: Plan): string[] {
  const ids = new Set<string>();
  for (const week of plan.weeks) {
    for (const s of week.sessions) ids.add(s.workoutId);
    if (week.progresAlt) ids.add(week.progresAlt);
  }
  return [...ids];
}

describe('built-in plans', () => {
  it('ships the four plans', () => {
    expect(builtinPlans.map((p) => p.id).sort()).toEqual([
      'back-to-form',
      'build-form',
      'keep-fit',
      'quick-boost',
    ]);
    for (const p of builtinPlans) expect(planSchema.safeParse(p).success).toBe(true);
  });

  it('has the designed number of weeks and light weeks', () => {
    const shape = Object.fromEntries(
      builtinPlans.map((p) => [p.id, p.weeks.map((w) => (w.light ? 'L' : '-')).join('')]),
    );
    expect(shape).toEqual({
      'back-to-form': '---L--',
      'build-form': '---L---L',
      'quick-boost': '---L',
      'keep-fit': '---L',
    });
  });

  it('every week has exactly one progres and one freestyle session', () => {
    for (const p of builtinPlans) {
      for (const [i, week] of p.weeks.entries()) {
        const slots = week.sessions.map((s) => s.slot).sort();
        expect(slots, `${p.id} week ${i + 1}`).toEqual(['freestyle', 'progres']);
      }
    }
  });

  it('every referenced workout exists', () => {
    for (const p of builtinPlans) {
      for (const week of p.weeks) {
        for (const s of week.sessions) expect(byId.has(s.workoutId), s.workoutId).toBe(true);
        if (week.progresAlt) expect(byId.has(week.progresAlt), week.progresAlt).toBe(true);
      }
    }
  });

  it('plan sessions fit their duration windows', () => {
    for (const p of builtinPlans) {
      const base = p.id === 'quick-boost' ? QUICK_BOOST_RANGE : DEFAULT_RANGE;
      for (const id of sessionIds(p)) {
        const [lo, hi] = DURATION_EXCEPTIONS[id] ?? base;
        const sec = totalDurationSec(get(id));
        expect(sec, `${p.id}: ${id} is ${sec}s`).toBeGreaterThanOrEqual(lo);
        expect(sec, `${p.id}: ${id} is ${sec}s`).toBeLessThanOrEqual(hi);
      }
    }
  });

  it('a light week never opens with an FTP test (the test is an opt-in alternative there)', () => {
    for (const p of builtinPlans) {
      p.weeks.forEach((week, i) => {
        if (!week.light) return;
        const progres = week.sessions.find((s) => s.slot === 'progres')?.workoutId ?? '';
        expect(get(progres).tags, `${p.id} week ${i + 1}: ${progres}`).not.toContain('test');
      });
    }
  });

  it('light weeks carry at most 75 % of the previous week hard minutes', () => {
    for (const p of builtinPlans) {
      const load = weeklyLoad(p, get);
      p.weeks.forEach((week, i) => {
        if (!week.light || i === 0) return;
        const prev = load[i - 1] ?? 0;
        const cur = load[i] ?? 0;
        expect(cur, `${p.id} week ${i + 1}: ${cur} vs ${prev}`).toBeLessThanOrEqual(prev * 0.75);
      });
    }
  });

  it('light weeks also stay light when 80-85 % time counts at half weight', () => {
    for (const p of builtinPlans) {
      p.weeks.forEach((week, i) => {
        if (!week.light || i === 0) return;
        const cur = sum(weekWorkouts(p, i).map(weightedMinutes));
        const prev = sum(weekWorkouts(p, i - 1).map(weightedMinutes));
        expect(cur, `${p.id} week ${i + 1}: ${cur} vs ${prev}`).toBeLessThanOrEqual(prev * 0.75);
      });
    }
  });

  it('no non-light week adds more than 50 % hard minutes over the previous non-light week', () => {
    // Up to a minute over is rounding, not a jump.
    for (const p of builtinPlans) {
      const load = weeklyLoad(p, get);
      let prev: number | undefined;
      p.weeks.forEach((week, i) => {
        if (week.light) return;
        const cur = load[i] ?? 0;
        if (prev !== undefined) {
          expect(cur, `${p.id} week ${i + 1}: ${cur} vs ${prev}`).toBeLessThanOrEqual(
            prev * 1.5 + 1,
          );
        }
        prev = cur;
      });
    }
  });

  it('weekly hard share fits the plan level', () => {
    const limits: Record<string, [number, number] | undefined> = {
      // The first beginner week is mostly easy on purpose.
      beginner: [0.2, 0.45],
      intermediate: [0, 0.55],
      short: [0, 0.55],
    };
    for (const p of builtinPlans) {
      const range = limits[p.level];
      if (!range) continue;
      const load = weeklyLoad(p, get);
      p.weeks.forEach((week, i) => {
        if (week.light) return;
        const total = sum(weekWorkouts(p, i).map((w) => totalDurationSec(w) / 60));
        const share = (load[i] ?? 0) / total;
        const where = `${p.id} week ${i + 1}: ${share.toFixed(3)}`;
        expect(share, where).toBeGreaterThanOrEqual(range[0]);
        expect(share, where).toBeLessThanOrEqual(range[1]);
      });
    }
  });

  it('a session length never makes a week lighter than the one before (light weeks aside)', () => {
    // Estimated load: an hour at FTP = 100. 5 % is within what a rider on a knob bike can feel.
    const load = (id: string, sessionMinutes: 30 | 45 | 60): number =>
      flattenWorkout(scaleForPlan(get(id), { sessionMinutes, difficulty: 0 })).reduce(
        (acc, s) => acc + (s.durationSec / 36) * ((s.ftpPctStart + s.ftpPctEnd) / 200) ** 2,
        0,
      );
    // Keep Fit is a loop with changing accents, not a progression.
    for (const p of builtinPlans.filter((x) => !x.loop)) {
      const layouts = ['progresFreestyle', 'doubleProgres'] as const;
      for (const [minutes, layout] of ([30, 45, 60] as const).flatMap((m) =>
        layouts.map((l) => [m, l] as const),
      )) {
        let prev = 0;
        p.weeks.forEach((week, i) => {
          if (week.light) return;
          // An FTP test counts as the ride it replaces.
          const ids = (['progres', 'freestyle'] as const).map((slot) => {
            const id = workoutOf(p, i + 1, slot, layout) ?? '';
            return get(id).tags.includes('test') ? (week.progresAlt ?? '') : id;
          });
          const cur = sum(ids.map((id) => load(id, minutes)));
          const where = `${p.id} ${layout} ${minutes} min week ${i + 1}: ${cur.toFixed(1)} vs ${prev.toFixed(1)}`;
          expect(cur, where).toBeGreaterThanOrEqual(prev * 0.95);
          prev = cur;
        });
      }
    }
  });

  it('Build Form at 45 min: week 6 is at least as hard as week 5, with all four eights', () => {
    const p = builtinPlans.find((x) => x.id === 'build-form') as Plan;
    const load = (i: number): number =>
      sum(
        weekWorkouts(p, i).flatMap((w) =>
          flattenWorkout(scaleForPlan(w, { sessionMinutes: 45, difficulty: 0 })).map(
            (s) => s.durationSec * ((s.ftpPctStart + s.ftpPctEnd) / 2) ** 2,
          ),
        ),
      );
    expect(load(5)).toBeGreaterThanOrEqual(load(4));
    for (const id of ['four-eights', 'four-eights-102']) {
      const w = scaleForPlan(get(id), { sessionMinutes: 45, difficulty: 0 });
      expect(w.blocks.find((b) => b.kind === 'repeat')?.times, id).toBe(4);
    }
  });

  it('safe start: no Tabata, 40/20 or sprints in the first week of any plan but the loop', () => {
    for (const p of builtinPlans.filter((x) => !x.loop)) {
      for (const minutes of [30, 45, 60] as const) {
        for (const w of weekWorkouts(p, 0)) {
          if (w.tags.includes('test')) continue;
          expect(w.tags, `${p.id}: ${w.id}`).not.toContain('hiit');
          expect(w.tags, `${p.id}: ${w.id}`).not.toContain('sprint');
          const scaled = scaleForPlan(w, { sessionMinutes: minutes, difficulty: 0 });
          const peak = Math.max(...flattenWorkout(scaled).map((s) => s.ftpPctEnd));
          expect(peak, `${p.id}: ${w.id}`).toBeLessThanOrEqual(115);
        }
      }
    }
  });

  it('a rider in the middle of the old Quick Boost goes on with the new one, ticks and history kept', () => {
    const p = builtinPlans.find((x) => x.id === 'quick-boost') as Plan;
    const at = '2026-12-20T10:00:00.000Z';
    const entry = (week: number, slot: 'progres' | 'freestyle', workoutId: string) =>
      ({ week, slot, workoutId, status: 'done', at }) as const;
    // Week 1 and half of week 2, ridden as the plan was before.
    const stored = {
      id: p.id,
      planId: p.id,
      startedAt: at,
      settings: {
        sessionMinutes: 45,
        difficulty: 0,
        layout: 'plusFreestyle',
        startWeek: 1,
      } as const,
      entries: [
        entry(1, 'progres', 'forty-twenty'),
        entry(1, 'freestyle', 'tabata-20-10'),
        entry(2, 'progres', 'four-fours'),
      ],
    };
    const progress = planProgressSchemaFor(p).parse(stored);
    expect(progress).toEqual(stored);
    expect(weekStatus(p, progress, 1)).toEqual({ progres: 'done', freestyle: 'done' });
    expect(nextSession(p, progress)).toMatchObject({
      week: 2,
      slot: 'freestyle',
      workoutId: p.weeks[1]?.sessions.find((s) => s.slot === 'freestyle')?.workoutId,
    });
    for (const e of progress.entries) expect(byId.has(e.workoutId), e.workoutId).toBe(true);
  });

  it('Quick Boost still has its Tabata, two sets, after the first week', () => {
    const p = builtinPlans.find((x) => x.id === 'quick-boost') as Plan;
    const weeks = p.weeks.flatMap((w, i) =>
      w.sessions.some((s) => s.workoutId === 'tabata-20-10') ? [i + 1] : [],
    );
    expect(weeks).toEqual([2]);
    for (const sessionMinutes of [30, 45, 60] as const) {
      const w = scaleForPlan(get('tabata-20-10'), { sessionMinutes, difficulty: 0 });
      expect(w.blocks.find((b) => b.kind === 'repeat')?.times).toBe(2);
    }
  });

  it('the optional easy ride stays easy and follows the session length', () => {
    for (const sessionMinutes of [30, 45, 60] as const) {
      const w = scaleForPlan(get(EASY_RIDE_ID), { sessionMinutes, difficulty: 0 });
      expect(Math.max(...flattenWorkout(w).map((s) => s.ftpPctStart))).toBeLessThanOrEqual(75);
      expect(Math.abs(totalDurationSec(w) / 60 - sessionMinutes)).toBeLessThanOrEqual(5);
    }
  });

  it('the 2 x 8 test tells the rider to average both efforts, as the app does', () => {
    const w = get('ftp-test-2x8');
    expect(w.localized?.en?.description).toContain('average of the two efforts');
    expect(w.localized?.pl?.description).toContain('średnią z obu');
    expect(w.description).toBe(w.localized?.en?.description);
  });

  it('hard minutes helper agrees with weeklyLoad', () => {
    const p = builtinPlans[0];
    if (!p) throw new Error('no plans');
    const load = weeklyLoad(p, get);
    expect(sum(weekWorkouts(p, 0).map(hardMinutes))).toBeCloseTo(load[0] ?? 0, 0);
  });

  it('plans and weeks have localized text', () => {
    for (const p of builtinPlans) {
      expect(p.localized?.pl?.name).toBeTruthy();
      expect(p.localized?.en?.description).toBeTruthy();
    }
  });
});

describe('built-in workouts', () => {
  it('every workout validates and its id equals the file name', () => {
    expect(Object.keys(workoutFiles).length).toBe(builtinWorkouts.length);
    for (const [file, raw] of Object.entries(workoutFiles)) {
      const r = workoutSchema.safeParse(raw);
      expect(r.success, `${file}: ${r.success ? '' : r.error.message}`).toBe(true);
      const base = file.replace(/^.*\//, '').replace(/\.json$/, '');
      expect((raw as { id: string }).id).toBe(base);
    }
  });

  it('ids are unique', () => {
    expect(new Set(builtinWorkouts.map((w) => w.id)).size).toBe(builtinWorkouts.length);
  });

  it('ships at least 80 freestyle library workouts', () => {
    const freestyle = builtinWorkouts.filter((w) => w.category === 'freestyle' && isLibrary(w));
    expect(freestyle.length).toBeGreaterThanOrEqual(80);
  });

  it('covers every classic workout category with at least 3 workouts', () => {
    const freestyle = builtinWorkouts.filter((w) => w.category === 'freestyle' && isLibrary(w));
    const ids = new Set(freestyle.map((w) => w.id));
    for (const [category, spec] of Object.entries(CATEGORY)) {
      const members =
        'tag' in spec
          ? freestyle.filter((w) => w.tags.includes(spec.tag)).map((w) => w.id)
          : spec.ids;
      for (const id of members)
        expect(ids.has(id), `${category}: unknown workout ${id}`).toBe(true);
      expect(members.length, category).toBeGreaterThanOrEqual(3);
    }
  });

  it('plan-only sessions are progres, everything else is freestyle', () => {
    for (const w of builtinWorkouts) expect(['progres', 'freestyle']).toContain(w.category);
    const progresSlotIds = new Set(
      builtinPlans.flatMap((p) =>
        p.weeks.flatMap((wk) => [
          ...wk.sessions.filter((s) => s.slot === 'progres').map((s) => s.workoutId),
          ...(wk.progresAlt ? [wk.progresAlt] : []),
        ]),
      ),
    );
    for (const w of builtinWorkouts.filter((x) => x.category === 'progres')) {
      expect(progresSlotIds.has(w.id), `${w.id} is progres but not in a progres slot`).toBe(true);
    }
  });

  it('has localized pl and en text and allowed tags', () => {
    for (const w of builtinWorkouts.filter(isLibrary)) {
      expect(w.localized?.pl?.name, w.id).toBeTruthy();
      expect(w.localized?.pl?.description, w.id).toBeTruthy();
      expect(w.localized?.en?.name, w.id).toBe(w.name);
      expect(w.localized?.en?.description, w.id).toBe(w.description);
      expect(w.tags.length, w.id).toBeGreaterThan(0);
      for (const t of w.tags) expect(ALLOWED_TAGS.has(t), `${w.id}: tag ${t}`).toBe(true);
    }
  });

  it('every workout description ends with a one-sentence rationale in both languages', () => {
    for (const w of builtinWorkouts) {
      expect(w.localized?.en?.description, w.id).toMatch(/ Why: [^]+\.$/);
      expect(w.localized?.pl?.description, w.id).toMatch(/ Po co: [^]+\.$/);
    }
  });

  it('a rationale only talks about standing or a named source where the workout fits', () => {
    for (const w of builtinWorkouts) {
      const why = (w.localized?.en?.description ?? '').split(' Why: ')[1] ?? '';
      const stands = flattenWorkout(w).some((s) => s.position === 'standing');
      if (/standing/i.test(why)) expect(stands, `${w.id}: why mentions standing`).toBe(true);
      if (/R[øo]nnestad/.test(why)) expect(w.id, w.id).toMatch(/^thirty-fifteen/);
      expect(why, w.id).not.toMatch(/\d %/);
    }
  });

  it('declares standard warm-up and cool-down scaling', () => {
    for (const w of builtinWorkouts) {
      expect(w.scaling, w.id).toBeDefined();
      const first = w.blocks[0];
      const last = w.blocks[w.blocks.length - 1];
      expect(first?.id).toBe(w.scaling?.warmupBlockId);
      expect(last?.id).toBe(w.scaling?.cooldownBlockId);
    }
  });

  // Known, deliberate or pending content findings (see the research notes). Remove an entry once fixed.
  const KNOWN: Record<string, DoseCode[]> = {
    // Long standing climbs are the point of these workouts.
    'the-wall': ['standing-bout'],
    'music-wall': ['standing-bout', 'standing-total'],
    'standing-climbs': ['standing-total'],
    // Hand-made demo predates the content design.
    'demo-mixed': ['standing-bout', 'cooldown-short'],
    // 30-minute class: 2.5 min cool-down, short by design.
    'class-hiit-30': ['cooldown-short'],
  };

  it('respects the dosing rules: cadence, sprints, standing (single source: domain/dose-rules)', () => {
    const codes: DoseCode[] = [
      'rpm-low',
      'rpm-high',
      'standing-rpm',
      'standing-light',
      'sprint-long',
    ];
    for (const w of builtinWorkouts) {
      const bad = doseWarnings(w).filter((x) => x.level === 'warn' && codes.includes(x.code));
      expect(bad.map((x) => `${w.id} ${x.blockId} ${x.code}`)).toEqual([]);
    }
  });

  it('has no dosing warnings beyond the documented exceptions', () => {
    for (const w of builtinWorkouts) {
      const found = [
        ...new Set(
          doseWarnings(w)
            .filter((x) => x.level === 'warn')
            .map((x) => x.code),
        ),
      ];
      expect(found.sort(), w.id).toEqual([...(KNOWN[w.id] ?? [])].sort());
    }
  });

  it('scales to 30, 45 and 60 minutes without error', () => {
    for (const w of builtinWorkouts) {
      for (const targetMinutes of [30, 45, 60] as const) {
        for (const difficultyPct of [-5, 0, 5] as const) {
          const scaled = scaleWorkout(w, { targetMinutes, difficultyPct });
          expect(totalDurationSec(scaled), `${w.id} @${targetMinutes}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('respects the dosing rules in every length and difficulty the app offers', () => {
    // Scaling moves %FTP (difficulty) and repeat counts (length) but not cadence or position, so a
    // standing sprint must keep its margin over the sprint threshold at -5 %.
    const RULES: DoseCode[] = [
      'rpm-low',
      'rpm-high',
      'standing-rpm',
      'standing-light',
      'standing-bout',
      'standing-total',
      'sprint-long',
    ];
    // Only in a stretched version: at 60 min the wall gets more standing repeats (before this rule).
    const KNOWN_SCALED: Record<string, DoseCode[]> = { 'the-wall': ['standing-total'] };
    const bad: string[] = [];
    for (const w of builtinWorkouts) {
      for (const targetMinutes of [30, 45, 60] as const) {
        for (const difficultyPct of [-5, 0, 5] as const) {
          const scaled = scaleWorkout(w, { targetMinutes, difficultyPct });
          for (const x of doseWarnings(scaled)) {
            if (x.level !== 'warn' || !RULES.includes(x.code)) continue;
            if ([...(KNOWN[w.id] ?? []), ...(KNOWN_SCALED[w.id] ?? [])].includes(x.code)) continue;
            bad.push(`${w.id} ${targetMinutes}min ${difficultyPct}% ${x.blockId} ${x.code}`);
          }
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('scaling reaches near the 45 minute target for plan sessions with a flex repeat', () => {
    for (const id of ['sweet-spot-3x8-90', 'vo2-5x3', 'music-mayday', 'easy-ride-45']) {
      const scaled = scaleWorkout(get(id), { targetMinutes: 45, difficultyPct: 0 });
      expect(Math.abs(totalDurationSec(scaled) - 2700), id).toBeLessThanOrEqual(300);
    }
  });

  it('music templates carry hints for main blocks and no track ids', () => {
    const music = builtinWorkouts.filter((w) => w.tags.includes('music') && isLibrary(w));
    expect(
      music.filter((w) => w.musicHints && Object.keys(w.musicHints).length > 0).length,
    ).toBeGreaterThanOrEqual(5);
    for (const w of music) {
      expect(w.musicCues, w.id).toEqual([]);
      expect(w.fallbackPlaylist, w.id).toEqual([]);
      const ids = new Set(flattenWorkout(w).map((s) => s.blockId));
      for (const [blockId, text] of Object.entries(w.musicHints ?? {})) {
        expect(ids.has(blockId), `${w.id}: hint for unknown block ${blockId}`).toBe(true);
        expect(text.length).toBeGreaterThan(10);
      }
    }
  });

  it('every main block of a music workout has a BPM hint', () => {
    for (const w of builtinWorkouts.filter((x) => x.tags.includes('music'))) {
      const main = w.blocks.slice(1, -1);
      const ids = main.flatMap((b) => (b.kind === 'repeat' ? b.blocks.map((c) => c.id) : [b.id]));
      // Warm-up spin-up steady blocks are not part of the music script.
      const spin = new Set(w.blocks.filter((b) => b.id.includes('-wu')).map((b) => b.id));
      for (const id of ids.filter((x) => !spin.has(x))) {
        const slot = slotOfBlock(w, id);
        expect(w.musicHints?.[id] ?? slot?.hint, `${w.id} block ${id}`).toMatch(/BPM/);
      }
    }
  });

  it('cues and labels are known tokens', () => {
    const cues = new Set([
      'standUp',
      'sitDown',
      'sprint',
      'attack',
      'goUntilFail',
      'breathe',
      'spinUp',
      'holdIt',
      'lastOne',
      ...NEON_GRID_CUES,
    ]);
    const labels = new Set([
      'warmup',
      'cooldown',
      'recovery',
      'climb',
      'sprint',
      'steady',
      'interval',
      'test',
    ]);
    const check = (text: string | undefined, known: Set<string>, where: string): void => {
      if (text === undefined) return;
      expect(text.startsWith('@') && known.has(text.slice(1)), `${where}: ${text}`).toBe(true);
    };
    for (const w of builtinWorkouts.filter(isLibrary)) {
      for (const b of w.blocks) {
        for (const c of b.kind === 'repeat' ? b.blocks : [b]) {
          check(c.cue, cues, `${w.id} ${c.id} cue`);
          check(c.label, labels, `${w.id} ${c.id} label`);
        }
      }
    }
  });

  it('tokens exist in both dictionaries', () => {
    for (const k of [
      'standUp',
      'sitDown',
      'sprint',
      'attack',
      'goUntilFail',
      'breathe',
      'spinUp',
      'holdIt',
      'lastOne',
      ...NEON_GRID_CUES,
    ]) {
      expect(en.coach[k as keyof typeof en.coach], k).toBeTruthy();
      expect(pl.coach[k as keyof typeof pl.coach], k).toBeTruthy();
    }
    for (const k of [
      'warmup',
      'cooldown',
      'recovery',
      'climb',
      'sprint',
      'steady',
      'interval',
      'test',
    ]) {
      expect(en.block[k as keyof typeof en.block], k).toBeTruthy();
      expect(pl.block[k as keyof typeof pl.block], k).toBeTruthy();
    }
  });

  it('tabata-lite only stretches warm-up and cool-down', () => {
    const sc = get('tabata-lite').scaling;
    expect(sc?.minTimes).toBe(8);
    expect(sc?.maxTimes).toBe(8);
  });

  it('recovery workouts never exceed 60 % FTP, long zone 2 rides never exceed 85 %', () => {
    const maxPct = (w: Workout): number =>
      Math.max(...flattenWorkout(w).map((x) => Math.max(x.ftpPctStart, x.ftpPctEnd)));
    for (const w of builtinWorkouts.filter((x) => x.tags.includes('recovery'))) {
      expect(maxPct(w), w.id).toBeLessThanOrEqual(60);
    }
    for (const id of ['zone2-60', 'zone2-cadence-60', 'zone2-75']) {
      expect(maxPct(get(id)), id).toBeLessThanOrEqual(85);
    }
  });

  it('FTP tests start with a 10 minute warm-up ramp', () => {
    for (const id of ['ftp-test-20', 'ftp-test-2x8']) {
      expect(flattenWorkout(get(id))[0]?.durationSec, id).toBe(600);
    }
  });

  it('ramp test climbs 6 % per minute from 50 % for 25 steps', () => {
    const t = get('ramp-test');
    expect(t.tags).toContain('test');
    const segs = flattenWorkout(t).filter((s) => s.label === '@test');
    expect(segs.map((s) => s.ftpPctStart)).toEqual(
      Array.from({ length: 25 }, (_, i) => 50 + 6 * i),
    );
    expect(segs.every((s) => s.durationSec === 60)).toBe(true);
    expect(segs[12]?.ftpPctStart).toBe(122);
    expect(segs[12]?.cue).toBe('@goUntilFail');
  });
  it('sprint-steps: each of the five sprints (the last one included) is followed by 3 min easy', () => {
    const blocks = get('sprint-steps').blocks;
    const sprints = blocks.flatMap((b, i) => (b.id.startsWith('ssx-s') ? [i] : []));
    expect(sprints).toHaveLength(5);
    for (const i of sprints) {
      const next = blocks[i + 1];
      expect(next?.kind, `after ${blocks[i]?.id}`).toBe('steady');
      expect(next?.kind === 'steady' ? next.durationSec : undefined, `after ${blocks[i]?.id}`).toBe(
        180,
      );
    }
  });
});

describe('class-format workouts', () => {
  const classes = builtinWorkouts.filter((w) => w.format === 'songs');

  it('ships at least four class workouts with slots covering every main block', () => {
    expect(classes.length).toBeGreaterThanOrEqual(4);
    for (const w of classes) {
      expect(w.id.startsWith('class-'), w.id).toBe(true);
      expect(w.songs?.length, w.id).toBeGreaterThanOrEqual(3);
      expect(w.songs?.[0]?.firstBlockId, w.id).toBe(w.blocks[0]?.id);
      expect(w.songs?.[w.songs.length - 1]?.lastBlockId, w.id).toBe(
        w.blocks[w.blocks.length - 1]?.id,
      );
    }
  });

  it('states a position on every block and keeps standing within limits', () => {
    for (const w of classes) {
      for (const b of w.blocks) {
        for (const c of b.kind === 'repeat' ? b.blocks : [b]) {
          expect(c.position, `${w.id} ${c.id}`).toBeDefined();
        }
      }
      const standing = doseWarnings(w).filter((x) => x.code.startsWith('standing-'));
      expect(standing, w.id).toEqual([]);
    }
  });

  it('slot ranges are ordered and contiguous over all blocks', () => {
    for (const w of classes) {
      const order = w.blocks.map((b) => b.id);
      let next = 0;
      for (const song of w.songs ?? []) {
        expect(order.indexOf(song.firstBlockId), `${w.id} ${song.id}`).toBe(next);
        next = order.indexOf(song.lastBlockId) + 1;
      }
      expect(next, w.id).toBe(order.length);
    }
  });

  // Owner decision (2026-11-26): the 30's sprint slot plays a song on the sprint cadence (105 BPM
  // at 105 rpm) instead of one on the recoveries between them; there every sprint is on the beat.
  const SPRINT_TEMPO_SLOTS = new Set(['class-neon-grid-30-s6']);
  // Pustynia (proposal, 12.12): two songs are ridden off the beat on purpose: the canyon at
  // 70-75 rpm to a 184 BPM song, and the night at a free 80-90 rpm cool-down to a 74 BPM one.
  const OFF_BEAT_SLOTS = new Set([
    'class-pustynia-52-s9',
    'class-pustynia-52-s12',
    'class-pustynia-30-s7',
  ]);

  it('slot tempo suits the cadence for at least half of its time (2 BPM = 1 RPM, half or double time)', () => {
    for (const w of classes) {
      for (const song of w.songs ?? []) {
        if (OFF_BEAT_SLOTS.has(song.id)) continue;
        const mid = ((song.bpm?.[0] ?? 0) + (song.bpm?.[1] ?? 0)) / 2;
        let ok = 0;
        let all = 0;
        let sprintOk = 0;
        let sprints = 0;
        for (const seg of flattenWorkout(w)) {
          if (slotOfBlock(w, seg.blockId)?.id !== song.id || seg.rpm === undefined) continue;
          all += seg.durationSec;
          const fits = matchBpm(mid, seg.rpm) !== undefined;
          if (fits) ok += seg.durationSec;
          if (seg.label === '@sprint') {
            sprints += seg.durationSec;
            if (fits) sprintOk += seg.durationSec;
          }
        }
        if (SPRINT_TEMPO_SLOTS.has(song.id)) {
          expect(sprints, `${w.id} ${song.id}`).toBeGreaterThan(0);
          expect(sprintOk, `${w.id} ${song.id}`).toBe(sprints);
        } else expect(ok / all, `${w.id} ${song.id}`).toBeGreaterThanOrEqual(0.5);
      }
    }
  });

  it('has PL and EN hints for every slot and a name that matches the duration', () => {
    for (const w of classes) {
      for (const song of w.songs ?? []) {
        expect(w.localized?.pl?.songHints?.[song.id], `${w.id} ${song.id} pl`).toMatch(/BPM/);
        expect(w.localized?.en?.songHints?.[song.id], `${w.id} ${song.id} en`).toBe(song.hint);
      }
      const named = Number(/(\d+)$/.exec(w.name)?.[1]);
      expect(Math.abs(totalDurationSec(w) / 60 - named), w.id).toBeLessThanOrEqual(1.5);
    }
  });

  it('plan scaling keeps song lengths', () => {
    for (const w of classes) {
      const scaled = scaleWorkout(w, { targetMinutes: 60, difficultyPct: 0 });
      expect(totalDurationSec(scaled), w.id).toBe(totalDurationSec(w));
    }
  });
});

describe('built-in experiences', () => {
  it('has at least one and unique ids', () => {
    expect(builtinExperiences.length).toBeGreaterThan(0);
    expect(new Set(builtinExperiences.map((e) => e.id)).size).toBe(builtinExperiences.length);
  });
  for (const e of builtinExperiences) {
    describe(e.id, () => {
      const workout = builtinWorkouts.find((w) => w.id === e.workoutRef.id);
      it('references an existing built-in class workout without problems', () => {
        expect(workout, 'workout').toBeDefined();
        expect(experienceProblems(e, workout!)).toEqual([]);
      });
      it('has Polish and English text', () => {
        for (const lang of ['pl', 'en'] as const) {
          const text = experienceText(e, lang);
          expect(text.title.trim(), lang).not.toBe('');
          expect(text.description.trim(), lang).not.toBe('');
        }
        expect(e.localized?.pl).toBeDefined();
      });
      it('uses only looks the theme defines', () => {
        if (e.worldTheme.theme === 'desert') {
          for (const c of e.worldTheme.chapters ?? [])
            expect(DESERT_LOOKS, c.look).toContain(c.look);
          return;
        }
        const theme = THEMES[e.worldTheme.theme];
        if (!theme) return;
        for (const c of e.worldTheme.chapters ?? []) {
          expect(Object.keys(theme.looks), c.look).toContain(c.look);
        }
      });
    });
  }
});
