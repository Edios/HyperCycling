import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { packageDirOf, thirdPartyNotices } from './third-party-notices';

const root = mkdtempSync(path.join(tmpdir(), 'notices-'));
const pkg = (name: string, files: Record<string, string>): string => {
  const dir = path.join(root, 'node_modules', name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name, version: '1.0.0', license: 'MIT' }),
  );
  for (const [file, text] of Object.entries(files)) writeFileSync(path.join(dir, file), text);
  return path.join(dir, 'index.js');
};
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('packageDirOf', () => {
  it('names the innermost package, scoped or not, whatever the slashes', () => {
    expect(packageDirOf('C:\\app\\node_modules\\react\\index.js')).toBe(
      'C:/app/node_modules/react',
    );
    expect(packageDirOf('\0/app/node_modules/a/node_modules/@b/c/d.js?commonjs')).toBe(
      '/app/node_modules/a/node_modules/@b/c',
    );
    expect(packageDirOf('/app/src/client/main.tsx')).toBeUndefined();
  });
});

describe('thirdPartyNotices', () => {
  it('lists each bundled package once, by name, with its licence texts', () => {
    const zed = pkg('zed', { LICENSE: 'Copyright Zed', 'README.md': 'not a licence' });
    const scoped = pkg('@a/b', { 'license.md': 'Copyright B', NOTICE: 'Notice of B' });
    const out = thirdPartyNotices([zed, scoped, zed, '/app/src/main.ts']);

    expect(out).toContain('zed 1.0.0 (MIT)\n\nCopyright Zed');
    expect(out.match(/Copyright Zed/g)).toHaveLength(1);
    expect(out).toContain('Notice of B');
    expect(out).not.toContain('not a licence');
    expect(out.indexOf('@a/b')).toBeLessThan(out.indexOf('zed 1.0.0'));
  });
});
