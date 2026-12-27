import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Settings show five groups, closed at first on a phone, so a link from another screen that
// means a particular setting must name its section (`/settings?section=music`). Only the general
// ways into Settings may open it bare: the route itself, the editor's menu and the Settings row of the Profile. The tab model only
// names the path (which tab it lights), it links nowhere.
const BARE_ALLOWED = new Set([
  'App.tsx',
  'ui/nav-tabs.ts',
  'editor/Editor.tsx',
  'profile/ProfileScreen.tsx',
]);

const ROOT = path.resolve(__dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return sources(full);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : [];
  });
}

describe('links into Settings', () => {
  it('name the section they mean', () => {
    const bare: string[] = [];
    for (const file of sources(ROOT)) {
      const rel = path.relative(ROOT, file).split(path.sep).join('/');
      if (BARE_ALLOWED.has(rel)) continue;
      const text = readFileSync(file, 'utf8');
      // "/settings" or "#/settings" closed by a quote or a backtick: no `?section=`.
      for (const m of text.matchAll(/["'`]#?\/settings["'`]/g)) {
        const line = text.slice(0, m.index).split('\n').length;
        bare.push(`${rel}:${line}`);
      }
    }
    expect(bare).toEqual([]);
  });
});
