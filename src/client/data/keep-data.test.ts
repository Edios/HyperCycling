import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionLog } from '../../domain/session-log';

const db = vi.hoisted(() => ({ logs: [] as { endedAt: string }[] }));
vi.mock('./repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      sessionLogs: { list: () => Promise.resolve(db.logs as SessionLog[]) },
      exportAll: () => Promise.resolve({ app: 'hypercycling', settings: null }),
    }),
}));

import {
  askForLastingStorage,
  BACKUP_KEY,
  exportNow,
  lastExportAt,
  restartReminder,
  ridesToBackUp,
} from './keep-data';

const rides = (n: number, from = Date.now()) =>
  Array.from({ length: n }, (_, i) => ({ endedAt: new Date(from + (i + 1) * 1000).toISOString() }));

function stubStorage(persisted: boolean) {
  const persist = vi.fn(() => Promise.resolve(false));
  vi.stubGlobal('navigator', {
    userAgent: '',
    storage: { persist, persisted: () => Promise.resolve(persisted) },
  });
  return persist;
}

beforeEach(() => {
  localStorage.clear();
  db.logs = [];
  vi.stubEnv('VITE_STORAGE', 'indexeddb');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('backup reminder', () => {
  it('is due from the fifth ride without a copy, history from before included', async () => {
    db.logs = rides(4);
    expect(await ridesToBackUp()).toBeUndefined();
    db.logs = rides(5);
    expect(await ridesToBackUp()).toBe(5);
  });

  it('waits for five more rides after "Not now" and after an export', async () => {
    const now = Date.now();
    db.logs = rides(6, now - 60_000);
    restartReminder();
    expect(await ridesToBackUp()).toBeUndefined();
    expect(lastExportAt()).toBeUndefined();
    db.logs = [...db.logs, ...rides(5, now + 60_000)];
    expect(await ridesToBackUp()).toBe(5);

    localStorage.clear();
    db.logs = rides(6, now - 60_000);
    const download = vi.fn();
    await exportNow(download);
    expect(download).toHaveBeenCalledOnce();
    expect(lastExportAt()).toBeDefined();
    expect(await ridesToBackUp()).toBeUndefined();
  });

  it('a failed export is not remembered as a copy', async () => {
    db.logs = rides(5, Date.now() - 60_000);
    await expect(exportNow(() => Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(lastExportAt()).toBeUndefined();
    expect(await ridesToBackUp()).toBe(5);
  });

  it('never shows with the local server, and survives a damaged entry', async () => {
    db.logs = rides(9);
    localStorage.setItem(BACKUP_KEY, '{oops');
    expect(await ridesToBackUp()).toBe(9);
    localStorage.setItem(BACKUP_KEY, '{"countFrom":7,"exportedAt":"x"}');
    expect(await ridesToBackUp()).toBe(9);
    vi.stubEnv('VITE_STORAGE', 'http');
    expect(await ridesToBackUp()).toBeUndefined();
  });
});

describe('askForLastingStorage', () => {
  it('asks once, and again only after 30 days', async () => {
    const persist = stubStorage(false);
    const day = 24 * 3600_000;
    const start = Date.now();
    await askForLastingStorage(new Date(start));
    await askForLastingStorage(new Date(start + 29 * day));
    expect(persist).toHaveBeenCalledTimes(1);
    await askForLastingStorage(new Date(start + 31 * day));
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('does not ask when already granted, on the local server, or without the API', async () => {
    const granted = stubStorage(true);
    await askForLastingStorage();
    expect(granted).not.toHaveBeenCalled();
    const server = stubStorage(false);
    vi.stubEnv('VITE_STORAGE', 'http');
    await askForLastingStorage();
    expect(server).not.toHaveBeenCalled();
    vi.stubEnv('VITE_STORAGE', 'indexeddb');
    vi.stubGlobal('navigator', { userAgent: '' });
    await expect(askForLastingStorage()).resolves.toBeUndefined();
  });
});
