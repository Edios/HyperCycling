/**
 * Music alignment report: how the block changes of an Experience sit on its music (beat, bar line,
 * chorus or drop, cadence vs tempo), from the same schedule the ride plays with the scenario's
 * YouTube uploads. Every cue sheet in the repo is applied, also to an Experience whose ride does
 * not use them yet, so the report shows what the sheets would say.
 *
 *   npm run music:align                              # Neon Grid 45 and 30, Markdown to stdout
 *   npm run music:align -- neon-grid-45 --out r.md   # chosen Experiences, also into a file
 *
 * Reads only the repo's JSON (cue sheets carry numbers, no audio).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { withUserMusic } from '../src/client/experience/musicMatch';
import { cueSheetSchema, type CueSheet } from '../src/domain/choreography';
import { experienceSchema, type Experience } from '../src/domain/experience';
import { alignRows, alignSummary, formatAlignReport } from '../src/domain/music-align';
import { flattenWorkout } from '../src/domain/segments';
import { effectiveMusicCues, workoutSchema, type Workout } from '../src/domain/workout';

const CONTENT = path.resolve('src/content');

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8')) as unknown;
const jsonFiles = (dir: string): string[] =>
  readdirSync(path.join(CONTENT, dir))
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(CONTENT, dir, f));

function loadAll(): { workouts: Map<string, Workout>; experiences: Map<string, Experience> } {
  const workouts = new Map<string, Workout>();
  for (const f of jsonFiles('workouts')) {
    const w = workoutSchema.parse(readJson(f));
    workouts.set(w.id, w);
  }
  const hints: Record<string, unknown> = {};
  for (const f of jsonFiles('music-hints')) Object.assign(hints, readJson(f));
  const sheets: CueSheet[] = jsonFiles('cue-sheets').map((f) => cueSheetSchema.parse(readJson(f)));
  const experiences = new Map<string, Experience>();
  for (const f of jsonFiles('experiences')) {
    const { choreography, ...raw } = readJson(f) as Record<string, unknown>;
    const id = String(raw.id);
    const e = experienceSchema.parse({
      ...raw,
      ...(raw.musicHints === undefined && hints[id] !== undefined ? { musicHints: hints[id] } : {}),
      cueSheets: sheets,
    });
    experiences.set(id, { ...e, ...(choreography === true ? { choreography: true } : {}) });
  }
  return { workouts, experiences };
}

function main(): void {
  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const outFile = outAt >= 0 ? args[outAt + 1] : undefined;
  const ids = args.filter((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));
  const { workouts, experiences } = loadAll();
  const chosen = ids.length > 0 ? ids : ['neon-grid-45', 'neon-grid-30'];
  const parts = [
    '# Music alignment report',
    '',
    'Times are ride time (m:ss). Off beat / off bar: block start minus the nearest beat / bar line of the song playing, seconds (+ = the block comes late). Nearest part: the song part closest to the block start (+ = the part comes after it). Bars: the block length in bars at the song tempo. Cadence: how the block RPM goes with the song tempo.',
    '',
  ];
  for (const id of chosen) {
    const e = experiences.get(id);
    if (!e) throw new Error(`Unknown Experience ${id}`);
    const base = workouts.get(e.workoutRef.id);
    if (!base) throw new Error(`Experience ${id}: unknown workout ${e.workoutRef.id}`);
    const w = withUserMusic(base, e, {}, { source: 'youtube', spotifyUsable: false });
    const input = {
      segments: flattenWorkout(w),
      cues: effectiveMusicCues(w),
      fallback: w.fallbackPlaylist,
    };
    const rows = alignRows(input);
    const on = (e as { choreography?: boolean }).choreography === true;
    const note = on
      ? 'Choreography is ON in this ride (the HUD counts the moves in on the beat).'
      : 'Choreography is OFF in this ride: the numbers show where the moves would fall with the sheets that exist.';
    parts.push(formatAlignReport(`${e.title} (${id})`, rows, alignSummary(input, rows), note));
  }
  const text = parts.join('\n');
  if (outFile) writeFileSync(outFile, text);
  process.stdout.write(text);
}

main();
