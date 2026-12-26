import 'fake-indexeddb/auto';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Repositories } from '../domain/repositories';
import { createHttpRepositories } from './http/index';
import { createIndexedDbRepositories } from './indexeddb/index';
import { oldActiveSession, oldLog, oldSettings, upgradedSettings } from './old-data';
import { createSqliteRepositories } from './sqlite/index';

/** Every reader of a store that already holds rows in the old format. */
async function expectUpgraded(repos: Repositories): Promise<void> {
  expect(await repos.settings.get()).toMatchObject(upgradedSettings);
  expect((await repos.activeSession.get())?.config.background).toBe('world');
  expect((await repos.sessionLogs.list())[0]?.config.background).toBe('world');
  expect((await repos.sessionLogs.get(oldLog.id))?.config.background).toBe('world');
  const bundle = await repos.exportAll();
  expect(bundle.settings).toMatchObject(upgradedSettings);
  expect(bundle.sessionLogs[0]?.config.background).toBe('world');
  expect(JSON.stringify(bundle)).not.toContain('hyperride');
  // and what was read can be saved again
  await repos.settings.put((await repos.settings.get())!);
  await repos.activeSession.put((await repos.activeSession.get())!);
}

const dir = mkdtempSync(join(tmpdir(), 'hypercycling-old-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('rows stored before the renames', () => {
  it('are read from the existing IndexedDB database under its old name', async () => {
    (await createIndexedDbRepositories()).close(); // creates the stores
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('spinning-tutor');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction(['singletons', 'sessionLogs'], 'readwrite');
        tx.objectStore('singletons').put(oldSettings, 'settings');
        tx.objectStore('singletons').put(oldActiveSession, 'activeSession');
        tx.objectStore('sessionLogs').put(oldLog);
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
      };
    });
    const repos = await createIndexedDbRepositories();
    await expectUpgraded(repos);
    repos.close();
  });

  it('are read from an existing SQLite database', async () => {
    const file = join(dir, 'old.db');
    createSqliteRepositories(file).close(); // creates the tables
    const db = new Database(file);
    const single = db.prepare('INSERT INTO singletons (key, json) VALUES (?, ?)');
    single.run('settings', JSON.stringify(oldSettings));
    single.run('activeSession', JSON.stringify(oldActiveSession));
    db.prepare('INSERT INTO sessionLogs (id, json, updated_at) VALUES (?, ?, ?)').run(
      oldLog.id,
      JSON.stringify(oldLog),
      oldLog.endedAt,
    );
    db.close();
    const repos = createSqliteRepositories(file);
    await expectUpgraded(repos);
    repos.close();
  });

  it('are read over HTTP from a server that still returns the old names', async () => {
    const replies: Record<string, unknown> = {
      '/api/settings': oldSettings,
      '/api/active-session': oldActiveSession,
      '/api/session-logs': [oldLog],
      [`/api/session-logs/${oldLog.id}`]: oldLog,
      '/api/export': { settings: oldSettings, sessionLogs: [oldLog] },
    };
    const reply = (async (url: string) =>
      Response.json(replies[new URL(url).pathname])) as unknown as typeof fetch;
    await expectUpgraded(createHttpRepositories('http://127.0.0.1:5175', reply));
  });
});
