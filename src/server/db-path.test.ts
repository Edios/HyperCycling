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

it('keeps the current name for new and existing databases', () => {
  const current = path.join(dir, 'spinning-tutor.db');
  expect(defaultDbPath(dir)).toBe(current);
  writeFileSync(current, '');
  expect(defaultDbPath(dir)).toBe(current);
});

it('opens hypercycling.db when it exists, also beside the older file', () => {
  const next = path.join(dir, 'hypercycling.db');
  writeFileSync(next, '');
  expect(defaultDbPath(dir)).toBe(next);
  writeFileSync(path.join(dir, 'spinning-tutor.db'), '');
  expect(defaultDbPath(dir)).toBe(next);
});
