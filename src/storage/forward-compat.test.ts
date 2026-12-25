import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Repositories } from '../domain/repositories';
import { DEFAULT_SETTINGS } from '../domain/settings';
import { createHttpRepositories } from './http/index';
import { createIndexedDbRepositories } from './indexeddb/index';
import { createSqliteRepositories } from './sqlite/index';

const config = { background: 'world', hud: 'solo', playerIds: [], music: true };
const shared: Record<string, unknown> = { ...DEFAULT_SETTINGS };
delete shared['hyperrideQuality'];
delete shared['hyperrideWorld'];
const settings = { ...shared, worldQuality: 'low', worldScene: 'road', lastSession: config };
const active = {
  workoutId: 'w1',
  config,
  snapshot: { segmentIndex: 0, workoutElapsedSec: 10, status: 'paused' },
  savedAt: '2026-05-01T09:10:00.000Z',
};
const log = {
  id: 's1',
  workoutId: 'w1',
  startedAt: '2026-05-01T09:00:00.000Z',
  endedAt: '2026-05-01T09:30:00.000Z',
  riddenSec: 1800,
  completed: true,
  playerIds: [],
  config,
};
const mapped = {
  hyperrideQuality: 'low',
  hyperrideWorld: 'road',
  lastSession: { background: 'hyperride' },
};

async function expectMappedReads(repos: Repositories): Promise<void> {
  expect(await repos.settings.get()).toMatchObject(mapped);
  expect((await repos.activeSession.get())?.config.background).toBe('hyperride');
  expect((await repos.sessionLogs.list())[0]?.config.background).toBe('hyperride');
  expect((await repos.sessionLogs.get('s1'))?.config.background).toBe('hyperride');
  const bundle = await repos.exportAll();
  expect(bundle.settings).toMatchObject(mapped);
  expect(bundle.sessionLogs[0]?.config.background).toBe('hyperride');
}

/** A change made after the rollback is saved, and the other choices survive it. */
async function expectSaves(repos: Repositories): Promise<void> {
  await repos.settings.put({ ...(await repos.settings.get())!, sounds: false });
  expect(await repos.settings.get()).toMatchObject({ ...mapped, sounds: false });
}

const dir = mkdtempSync(join(tmpdir(), 'hypercycling-next-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('rows written by the next version', () => {
  it('are read from IndexedDB and can be saved', async () => {
    const name = 'forward-compat';
    (await createIndexedDbRepositories(name)).close(); // creates the stores
    const db = await openDB(name);
    await db.put('singletons', settings, 'settings');
    await db.put('singletons', active, 'activeSession');
    await db.put('sessionLogs', log);
    db.close();
    const repos = await createIndexedDbRepositories(name);
    await expectMappedReads(repos);
    await expectSaves(repos);
    repos.close();
  });

  it('are read from SQLite and can be saved', async () => {
    const file = join(dir, 'next.db');
    createSqliteRepositories(file).close(); // creates the tables
    const db = new Database(file);
    const single = db.prepare('INSERT INTO singletons (key, json) VALUES (?, ?)');
    single.run('settings', JSON.stringify(settings));
    single.run('activeSession', JSON.stringify(active));
    db.prepare('INSERT INTO sessionLogs (id, json, updated_at) VALUES (?, ?, ?)').run(
      log.id,
      JSON.stringify(log),
      log.endedAt,
    );
    db.close();
    const repos = createSqliteRepositories(file);
    await expectMappedReads(repos);
    await expectSaves(repos);
    repos.close();
  });

  it('are read by a cached client from a newer server', async () => {
    const replies: Record<string, unknown> = {
      '/api/settings': settings,
      '/api/active-session': active,
      '/api/session-logs': [log],
      '/api/session-logs/s1': log,
      '/api/export': { settings, sessionLogs: [log] },
    };
    const reply = (async (url: string) =>
      Response.json(replies[new URL(url).pathname])) as unknown as typeof fetch;
    await expectMappedReads(createHttpRepositories('http://127.0.0.1:5175', reply));
  });
});
