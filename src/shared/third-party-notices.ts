import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export const NOTICES_FILE = 'THIRD-PARTY-NOTICES.txt';

const LICENCE_FILE = /^(licen[cs]e|notice|copying)([-.].*)?$/i;

/** The folder of the npm package a bundled module comes from; nothing for the app's own code. */
export function packageDirOf(moduleId: string): string | undefined {
  const id = moduleId.replaceAll('\\', '/').replace(/^\0+/, '').split('?')[0]!;
  return /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id)?.[1];
}

function noticeOf(dir: string): { name: string; text: string } {
  const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8')) as {
    name: string;
    version: string;
    license?: string;
  };
  const texts = readdirSync(dir)
    .filter((f) => LICENCE_FILE.test(f))
    .sort()
    .map((f) => readFileSync(path.join(dir, f), 'utf8').trim());
  const head = `${pkg.name} ${pkg.version} (${pkg.license ?? 'licence not named'})`;
  return { name: pkg.name, text: [head, ...texts].join('\n\n') };
}

/** One text with the copyright and licence notices of every package among these modules. */
export function thirdPartyNotices(moduleIds: Iterable<string>): string {
  const dirs = new Set<string>();
  for (const id of moduleIds) {
    const dir = packageDirOf(id);
    if (dir !== undefined && existsSync(path.join(dir, 'package.json'))) dirs.add(dir);
  }
  const notices = [...dirs].map(noticeOf).sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const intro =
    'HyperCycling includes the following third-party software. The fonts (Barlow) have their own licence in fonts/OFL.txt.';
  // A package installed twice with the same notice is listed once.
  const texts = new Set(notices.map((n) => n.text));
  return `${[intro, ...texts].join(`\n\n${'-'.repeat(72)}\n\n`)}\n`;
}

/** Writes the notices of what the build really bundles next to the app (MIT and others ask it). */
export function thirdPartyNoticesPlugin(): Plugin {
  return {
    name: 'spinning-tutor:third-party-notices',
    apply: 'build',
    generateBundle(_options, bundle) {
      const ids = Object.values(bundle).flatMap((c) => (c.type === 'chunk' ? c.moduleIds : []));
      this.emitFile({ type: 'asset', fileName: NOTICES_FILE, source: thirdPartyNotices(ids) });
    },
  };
}
