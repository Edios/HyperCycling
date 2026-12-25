import { matchBpm } from './bpm-match';
import { DESERT_LOOKS, DESERT, type DesertLookId } from './desert-world';
import { compileDirector, directorScriptSchema, MAX_ROLL_DEG, newShot, shotAt } from './director';
import { doseWarnings } from './dose-rules';
import { experienceProblems, experienceSchema, resolveChapters } from './experience';
import { flattenWorkout, positionOf } from './segments';
import { totalDurationSec, workoutSchema } from './workout';

/**
 * Checks a directed ride before it goes into the app: the three files (workout, Experience,
 * director script) against the app's own schemas and compiler, and against the directing rules
 * (announced efforts, pacing, comfort). Used by the Experience Studio skill and its script
 * (scripts/experience-studio.ts). Pure: raw JSON in, texts for the author out.
 */

/** Under this length a ride is a demo: it is never listed, so the rules for a whole ride rest. */
export const DEMO_MAX_SEC = 10 * 60;
/** Something new on screen at least this often, seconds. */
export const MAX_QUIET_SEC = 25;
/** A coach text comes this long before the change it is about, seconds. */
export const CUE_LEAD_SEC: readonly [number, number] = [2, 12];
/** Coach texts are at least this far apart, seconds. */
export const CUE_GAP_SEC = 5;
/** The last effort of a ride is at most this. */
export const LAST_EFFORT_MAX = 4;
/** Effort 10 lasts at most this long, seconds (the app's own sprint rule starts above it). */
export const ALL_OUT_MAX_SEC = 30;

export interface RideFiles {
  workout: unknown;
  experience: unknown;
  director: unknown;
}

export interface RideReport {
  /** The ride cannot be used, or breaks a rule nobody may break. */
  errors: string[];
  /** Fix it, or say why it stays. */
  warnings: string[];
  /** Only for a demo: what a whole ride would still need. */
  demoNotes: string[];
  demo: boolean;
  totalSec: number;
}

/** Dosing rules a ride of a few minutes cannot keep. */
const WHOLE_RIDE_RULES: readonly string[] = ['warmup-short', 'cooldown-short'];

const isLook = (id: string): id is DesertLookId => (DESERT_LOOKS as readonly string[]).includes(id);

export function checkRide(files: RideFiles): RideReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const demoNotes: string[] = [];
  const report = { errors, warnings, demoNotes, demo: false, totalSec: 0 };

  const w = workoutSchema.safeParse(files.workout);
  const e = experienceSchema.safeParse(files.experience);
  const d = directorScriptSchema.safeParse(files.director);
  for (const [name, r] of [
    ['workout', w],
    ['experience', e],
    ['director', d],
  ] as const) {
    if (r.success) continue;
    for (const i of r.error.issues) errors.push(`${name}: ${i.path.join('.')}: ${i.message}`);
  }
  if (!w.success || !e.success || !d.success) return report;
  const [workout, experience, script] = [w.data, e.data, d.data];

  report.totalSec = totalDurationSec(workout);
  report.demo = report.totalSec < DEMO_MAX_SEC;
  /** Counts for a whole ride only. */
  const whole = report.demo ? demoNotes : errors;

  // the three files are one ride
  if (experience.workoutRef.id !== workout.id)
    errors.push(`experience: workoutRef is ${experience.workoutRef.id}, not ${workout.id}`);
  if (script.experience !== experience.id)
    errors.push(`director: experience is ${script.experience}, not ${experience.id}`);
  if (experience.worldTheme.theme !== 'desert')
    errors.push('experience: only the desert world follows a director script');
  if (experience.preview === undefined)
    errors.push('experience: a new ride needs a preview flag, or every rider sees it');
  if (
    workout.musicCues.length + workout.fallbackPlaylist.length > 0 ||
    workout.songs?.some((s) => s.track || s.tracks)
  )
    errors.push('workout: no recordings in a workout, only a tempo and a hint for each song');
  for (const p of experienceProblems(experience, workout))
    (p.startsWith('length ') ? whole : errors).push(`experience: ${p}`);

  const segments = flattenWorkout(workout);
  const { plan, problems } = compileDirector(script, workout, segments);
  errors.push(...problems.map((p) => `director: ${p}`));

  // the same chapters with the script and without it
  const chapters = resolveChapters(experience, workout).map((c) => `${c.startSec} ${c.look}`);
  const scenes = plan.scenes.map((s) => `${s.startSec} ${s.look}`);
  if (chapters.join() !== scenes.join())
    errors.push(
      `director: scenes (${scenes.join(', ')}) differ from chapters (${chapters.join(', ')})`,
    );

  for (const scene of script.scenes) {
    if (!isLook(scene.look)) {
      errors.push(`${scene.id}: unknown look ${scene.look}`);
      continue;
    }
    // drawn only where the scenery has them: elsewhere the rider would see nothing
    const { scenery } = DESERT[scene.look];
    for (const a of scene.announce ?? []) {
      const needs = a.as === 'gate' ? 'canyon' : 'dunes';
      if (scenery !== needs)
        errors.push(`${scene.id}: "${a.as}" is drawn only in the ${needs} look, not ${scene.look}`);
    }
    const slot = workout.songs?.[scene.slot];
    if (slot?.bpm && (scene.bpm < slot.bpm[0] || scene.bpm > slot.bpm[1]))
      errors.push(`${scene.id}: ${scene.bpm} BPM is outside the slot's ${slot.bpm.join('-')}`);
    const placed = plan.scenes.find((s) => s.id === scene.id);
    const inScene = segments.filter(
      (s) =>
        placed &&
        s.rpm !== undefined &&
        s.startSec >= placed.startSec &&
        s.startSec < placed.endSec,
    );
    const sum = (list: typeof inScene): number => list.reduce((t, s) => t + s.durationSec, 0);
    const onBeat = inScene.filter((s) => matchBpm(scene.bpm, s.rpm!) !== undefined);
    if (sum(onBeat) < sum(inScene) / 2)
      warnings.push(`${scene.id}: legs are off the beat for most of the song (2 BPM = 1 rpm)`);
  }

  // effort: said before it comes, and an easy end
  segments.slice(1).forEach((s, i) => {
    const prev = segments[i]!;
    const step = Math.abs(s.effortStart - prev.effortEnd) >= 2;
    if (!step && positionOf(s) === positionOf(prev)) return;
    const said = plan.cues.some((c) => {
      const lead = s.startSec - c.atSec;
      return lead >= CUE_LEAD_SEC[0] && lead <= CUE_LEAD_SEC[1];
    });
    if (!said)
      errors.push(`${s.blockId}: no coach text ${CUE_LEAD_SEC.join('-')} s before this change`);
  });
  plan.cues.forEach((c, i) => {
    const prev = plan.cues[i - 1];
    if (prev && c.atSec - prev.atSec < CUE_GAP_SEC)
      errors.push(
        `coach texts at ${prev.atSec.toFixed(1)} and ${c.atSec.toFixed(1)} s are too close`,
      );
  });
  const last = segments[segments.length - 1];
  if (last && last.effortEnd > LAST_EFFORT_MAX)
    errors.push(`${last.blockId}: a ride ends easy, effort ${LAST_EFFORT_MAX} at most`);
  for (const s of segments) {
    if (Math.max(s.effortStart, s.effortEnd) === 10 && s.durationSec > ALL_OUT_MAX_SEC)
      errors.push(`${s.blockId}: effort 10 for ${s.durationSec} s, ${ALL_OUT_MAX_SEC} s at most`);
  }
  for (const x of doseWarnings(workout)) {
    const text = `dosing: ${x.code} ${x.blockId ?? ''} ${JSON.stringify(x.params)}`;
    if (x.level === 'info') warnings.push(text);
    else (WHOLE_RIDE_RULES.includes(x.code) ? whole : errors).push(text);
  }

  // comfort: no sudden camera (per tenth of a second), whatever the single moves say
  const a = newShot();
  const b = newShot();
  let fast: string | undefined;
  for (let t = 0; t < report.totalSec && !fast; t += 0.1) {
    shotAt(plan.moves, t, a);
    shotAt(plan.moves, t + 0.1, b);
    const cut = plan.scenes.some((s) => s.startSec > t && s.startSec <= t + 0.1);
    if (cut) continue;
    if (Math.abs(b.roll) > MAX_ROLL_DEG || Math.abs(b.roll - a.roll) > 0.4) fast = 'roll';
    else if (Math.abs(b.height - a.height) > 0.3) fast = 'height';
    else if (Math.abs(b.fov - a.fov) > 0.5) fast = 'fov';
    if (fast)
      errors.push(`camera: ${fast} changes too fast at ${t.toFixed(1)} s, give it more bars`);
  }

  // pacing: a new scene, shot, speed or announcement
  const news = [
    0,
    ...plan.scenes.map((s) => s.startSec),
    ...plan.moves.map((m) => m.startSec),
    ...plan.announces.flatMap((x) => [x.fromSec, x.atSec]),
    report.totalSec,
  ].sort((x, y) => x - y);
  news.slice(1).forEach((t, i) => {
    const from = news[i]!;
    if (t - from > MAX_QUIET_SEC)
      warnings.push(`nothing new on screen from ${Math.round(from)} to ${Math.round(t)} s`);
  });
  return report;
}
