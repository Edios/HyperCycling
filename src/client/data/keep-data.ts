import type { SessionLog } from '../../domain/session-log';
import { isTestMode } from '../testmode/test-mode';
import { exportFileName, exportToFile, triggerDownload, type DownloadFn } from './import-export';
import { getRepositories } from './repositories';

/** A copy is suggested after this many rides without one. */
export const RIDES_PER_REMINDER = 5;
/** The browser may turn the request down (or ask the rider): not more often than this. */
const ASK_AGAIN_MS = 30 * 24 * 3600_000;

/** Removed by "Clear all data" like every key with this prefix. */
export const BACKUP_KEY = 'hypercycling.backup';

interface BackupState {
  /** Last "Export data". */
  exportedAt?: string;
  /** The rides are counted from here: an export, an import or "Not now". */
  countFrom?: string;
  /** Last request for lasting storage. */
  askedAt?: string;
}

/**
 * Only the browser build keeps the data in the browser; the local server has a database file with
 * its own backups, and the demo profile of the test mode is not worth a copy.
 */
export function dataLivesInBrowser(): boolean {
  return import.meta.env.VITE_STORAGE === 'indexeddb' && !isTestMode();
}

/** Undefined when the storage is blocked: then nothing could be remembered, so nothing is asked. */
function read(): BackupState | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    const text = (key: keyof BackupState): Partial<BackupState> => {
      const v = (value as Record<string, unknown>)[key];
      return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? { [key]: v } : {};
    };
    return { ...text('exportedAt'), ...text('countFrom'), ...text('askedAt') };
  } catch (err) {
    return err instanceof SyntaxError ? {} : undefined;
  }
}

function patch(change: BackupState): void {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify({ ...read(), ...change }));
  } catch (err) {
    console.warn('Remembering the backup state failed', err);
  }
}

export const lastExportAt = (): string | undefined => read()?.exportedAt;

/** "Not now", or a file just imported: the next reminder waits for new rides. */
export function restartReminder(now = new Date()): void {
  patch({ countFrom: now.toISOString() });
}

/** "Export data": downloads the file and remembers when. */
export async function exportNow(download: DownloadFn = triggerDownload): Promise<void> {
  const now = new Date();
  await download(await exportToFile(await getRepositories()), exportFileName(now));
  patch({ exportedAt: now.toISOString(), countFrom: now.toISOString() });
}

export function ridesSince(logs: readonly SessionLog[], from: string | undefined): number {
  const start = from === undefined ? -Infinity : Date.parse(from);
  return logs.filter((l) => Date.parse(l.endedAt) > start).length;
}

/** How many rides have no copy yet, when that is enough for a reminder; undefined otherwise. */
export async function ridesToBackUp(): Promise<number | undefined> {
  const state = read();
  if (!dataLivesInBrowser() || !state) return undefined;
  const repos = await getRepositories();
  const rides = ridesSince(await repos.sessionLogs.list(), state.countFrom);
  return rides >= RIDES_PER_REMINDER ? rides : undefined;
}

/** Whether the browser promised not to clear the data by itself; undefined when it cannot tell. */
export async function isStoragePersistent(): Promise<boolean | undefined> {
  try {
    return await navigator.storage?.persisted?.();
  } catch {
    return undefined;
  }
}

/**
 * Asks the browser to keep the data when space runs low. Called after a ride is saved: by then
 * there is something to keep, and browsers are more willing to agree on a site in use.
 */
export async function askForLastingStorage(now = new Date()): Promise<void> {
  if (!dataLivesInBrowser()) return;
  const state = read();
  if (!state) return;
  if (state.askedAt && now.getTime() - Date.parse(state.askedAt) < ASK_AGAIN_MS) return;
  if (typeof navigator.storage?.persist !== 'function') return;
  if (await isStoragePersistent()) return;
  patch({ askedAt: now.toISOString() });
  try {
    await navigator.storage.persist();
  } catch (err) {
    console.warn('Asking for lasting storage failed', err);
  }
}
