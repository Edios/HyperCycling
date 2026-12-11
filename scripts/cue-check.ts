/**
 * Checks the cue sheets (src/content/cue-sheets) for CI: schema, beat grid, the songs that use
 * them, the anchors, and that the repository holds no audio or video. Rules: src/domain/cue-check.ts.
 *
 *   npm run cue:check          # errors fail (exit 1), warnings are listed
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { checkCueSheets, type CueFile } from '../src/domain/cue-check';
import { musicHintSchema, type MusicHint } from '../src/domain/experience';

const CONTENT = path.resolve('src/content');
const SHEETS = path.join(CONTENT, 'cue-sheets');

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

function trackedPaths(): string[] {
  try {
    return execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch {
    // no git (a source archive): look through the folders that ship
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? walk(path.join(dir, e.name))
          : [path.relative('.', path.join(dir, e.name))],
      );
    return ['src', 'public', 'scripts'].flatMap(walk);
  }
}

const files: CueFile[] = readdirSync(SHEETS)
  .sort()
  .map((name) => ({ name, raw: readJson(path.join(SHEETS, name)) }));
const hintsSchema = z.record(z.string(), z.array(musicHintSchema));
const hints: Record<string, MusicHint[]> = {};
for (const f of readdirSync(path.join(CONTENT, 'music-hints')).filter((n) => n.endsWith('.json'))) {
  Object.assign(
    hints,
    hintsSchema.parse(readJson(path.join(CONTENT, 'music-hints', f))) as Record<
      string,
      MusicHint[]
    >,
  );
}

const r = checkCueSheets({ files, hints, paths: trackedPaths() });
for (const w of r.warnings) console.log(`warning  ${w}`);
for (const e of r.errors) console.log(`ERROR    ${e}`);
console.log(
  `cue:check: ${r.sheets} sheet(s), ${r.errors.length} error(s), ${r.warnings.length} warning(s)`,
);
process.exit(r.errors.length > 0 ? 1 : 0);
