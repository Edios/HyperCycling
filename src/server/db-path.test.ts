import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { defaultDbPath } from './db-path';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'hypercycling-path-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('names a new database hypercycling.db', () => {
  expect(defaultDbPath(dir)).toBe(path.join(dir, 'hypercycling.db'));
});

it('keeps using the database of an installation from before the rebrand', () => {
  writeFileSync(path.join(dir, 'spinning-tutor.db'), '');
  expect(defaultDbPath(dir)).toBe(path.join(dir, 'spinning-tutor.db'));
  writeFileSync(path.join(dir, 'hypercycling.db'), '');
  expect(defaultDbPath(dir)).toBe(path.join(dir, 'hypercycling.db'));
});
