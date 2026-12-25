import { beforeEach, describe, expect, it } from 'vitest';
import type { Repositories } from '../../domain/repositories';
import { loadHudLayouts, HUD_LAYOUTS_KEY } from '../training/hud/v3/custom-layout';
import { createLibraryStore } from '../music/library/library';
import { readDeviceData, writeDeviceData } from './device-data';
import { exportToFile, importFromFile, readBlobText } from './import-export';

const SONGS = JSON.stringify([{ id: 'abc', title: 'Song', bpm: 128, bpmSource: 'manual' }]);
const EMPTY = {
  app: 'hypercycling',
  schemaVersion: 1,
  exportedAt: '2026-01-01T00:00:00.000Z',
  workouts: [],
  players: [],
  planProgress: [],
  sessionLogs: [],
  settings: null,
};
const repos = {
  exportAll: () => Promise.resolve(EMPTY),
  replaceAll: () => Promise.resolve(),
  settings: { get: () => Promise.resolve(undefined) },
} as unknown as Repositories;
const fileOf = (value: unknown): Blob => new Blob([JSON.stringify(value)]);

beforeEach(() => localStorage.clear());

describe('device data in the export', () => {
  it('brings the screen layouts and the song library back after a clear', async () => {
    const layouts = JSON.stringify(loadHudLayouts());
    localStorage.setItem(HUD_LAYOUTS_KEY, layouts);
    createLibraryStore().set([{ id: 'abc', title: 'Song', bpm: 128, bpmSource: 'manual' }]);
    const file = await exportToFile(repos);
    localStorage.clear();

    expect(await importFromFile(repos, file, { download: undefined })).toEqual({ ok: true });
    expect(localStorage.getItem(HUD_LAYOUTS_KEY)).toBe(layouts);
    expect(createLibraryStore().get()[0]?.bpm).toBe(128);
  });

  it('leaves this device alone for a file made before the section existed', async () => {
    writeDeviceData(JSON.stringify({ device: { songLibrary: SONGS } }));
    await importFromFile(repos, fileOf(EMPTY), { download: undefined });
    expect(readDeviceData()).toEqual({ songLibrary: SONGS });
  });

  it('adds no section when there is nothing to carry, and ignores a wrong one', async () => {
    expect(await readBlobText(await exportToFile(repos))).not.toContain('"device"');
    writeDeviceData(JSON.stringify({ device: { songLibrary: 5, hudLayouts: null } }));
    expect(readDeviceData()).toBeUndefined();
  });
});
