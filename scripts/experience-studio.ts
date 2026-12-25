/**
 * Experience Studio: checks a directed ride and shows it in the real app before it is part of it.
 * <dir> holds workout.json, experience.json and director.json; nothing is written into src/content.
 *
 *   npm run experience:studio -- check <dir>
 *   npm run experience:studio -- shots <dir> <out> 6,40,75 [--size=1280x720] [--quality=cinema]
 *   npm run experience:studio -- preview <dir>      # runs until it is stopped (Ctrl+C)
 *
 * Skill: .claude/skills/experience-studio. Rules: src/domain/experience-check.ts.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { createServer, type Plugin, type ViteDevServer } from 'vite';
import { checkRide } from '../src/domain/experience-check';
import { withStudioRide } from '../src/shared/studio-ride';

const PORT = 5181;
const PARTS = ['workout', 'experience', 'director'] as const;
/** The ride starts this long before a still, so the road is at full speed. */
const RUN_UP_SEC = 3;
/** The first page waits until Vite has prepared the packages, which takes minutes on a busy PC. */
const COLD_START_MS = 300_000;

const fileOf = (dir: string, part: string): string => path.resolve(dir, `${part}.json`);

function readRide(dir: string) {
  const [workout, experience, director] = PARTS.map(
    (p) => JSON.parse(readFileSync(fileOf(dir, p), 'utf8')) as unknown,
  );
  return { workout, experience: experience as { id: string }, director };
}

/** Prints the report; true = no errors. */
function check(dir: string): boolean {
  const r = checkRide(readRide(dir));
  for (const x of r.errors) console.log(`ERROR    ${x}`);
  for (const x of r.warnings) console.log(`warning  ${x}`);
  for (const x of r.demoNotes) console.log(`demo     ${x}`);
  console.log(
    `${path.basename(dir)}: ${r.totalSec} s${r.demo ? ' (demo)' : ''}, ` +
      `${r.errors.length} error(s), ${r.warnings.length} warning(s)`,
  );
  return r.errors.length === 0;
}

async function serve(dir: string): Promise<ViteDevServer> {
  process.env.VITE_STORAGE = 'indexeddb';
  const plugin: Plugin = {
    name: 'experience-studio',
    enforce: 'pre',
    transform(code, id) {
      const out = withStudioRide(id, code, readRide(dir));
      if (out === undefined) return undefined;
      for (const p of PARTS) this.addWatchFile(fileOf(dir, p));
      return { code: out, map: null };
    },
  };
  const server = await createServer({ plugins: [plugin], server: { port: PORT } });
  await server.listen();
  return server;
}

async function shots(
  dir: string,
  out: string,
  times: number[],
  flags: Map<string, string>,
): Promise<boolean> {
  const [width = 1280, height = 720] = (flags.get('size') ?? '1280x720').split('x').map(Number);
  mkdirSync(out, { recursive: true });
  const id = readRide(dir).experience.id;
  const server = await serve(dir);
  const args = ['--mute-audio', '--enable-gpu', '--ignore-gpu-blocklist'];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  const browser = await chromium.launch({ args });
  let failed = 0;
  try {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: 'no-preference',
    });
    page.on('pageerror', (e) => {
      failed++;
      console.log(`ERROR    ${e.message}`);
    });
    const canvas = page.getByTestId('world-canvas');
    await page.goto(`http://127.0.0.1:${PORT}/#/dev/world?exp=${id}`, { timeout: COLD_START_MS });
    await canvas.waitFor({ timeout: COLD_START_MS });
    for (const sec of times) {
      const from = Math.max(0, sec - RUN_UP_SEC);
      const quality = flags.get('quality') ?? 'high';
      const url = `http://127.0.0.1:${PORT}/#/dev/world?exp=${id}&t=${from}&quality=${quality}`;
      await page.goto('about:blank');
      await page.goto(url);
      await canvas.waitFor();
      const panel = page.getByRole('button', { name: 'Hide the panel' });
      if (await panel.isVisible()) await panel.click();
      await page.waitForTimeout((sec - from) * 1000);
      const file = path.join(out, `${String(sec).padStart(4, '0')}.png`);
      await page.screenshot({ path: file });
      console.log(file);
    }
  } finally {
    await browser.close();
    await server.close();
  }
  return failed === 0;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const [command, dir, out, times] = argv.filter((a) => !a.startsWith('--'));
  const flags = new Map(
    argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=') as [string, string]),
  );
  if (!dir || !['check', 'shots', 'preview'].includes(command ?? '')) {
    throw new Error('usage: experience:studio -- check|shots|preview <dir> [<out> <sec,sec,...>]');
  }
  if (!check(dir)) {
    process.exitCode = 1;
    return;
  }
  if (command === 'shots') {
    const list = (times ?? '').split(',').map(Number);
    if (!out || list.some((t) => !(t > 0))) throw new Error('shots needs <out> and seconds: 6,40');
    if (!(await shots(dir, path.resolve(out), list, flags))) process.exitCode = 1;
  } else if (command === 'preview') {
    await serve(dir);
    const ride = readRide(dir) as { workout: { id: string }; experience: { id: string } };
    const origin = `http://127.0.0.1:${PORT}/`;
    console.log(`picture  ${origin}#/dev/world?exp=${ride.experience.id}`);
    console.log(
      `ride it  ${origin}?pustynia=1#/setup/${ride.workout.id}?exp=${ride.experience.id}`,
    );
  }
}

void main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
