import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../domain/settings';
import { bundle, ride, workout } from '../../storage/contract';
import { createIndexedDbRepositories } from '../../storage/indexeddb';
import { exportFileName, exportToFile, importFromFile, readBlobText } from './import-export';

let n = 0;
const makeRepos = () => createIndexedDbRepositories(`ie-db-${++n}`);
const file = (content: unknown): File =>
  new File([typeof content === 'string' ? content : JSON.stringify(content)], 'in.json');

describe('exportFileName', () => {
  it('formats local time as YYYYMMDD-HHmm', () => {
    const d = new Date(2026, 0, 2, 3, 4, 59);
    expect(exportFileName(d)).toBe('hypercycling-20260102-0304.json');
    expect(exportFileName(d, 'hypercycling-backup')).toBe('hypercycling-backup-20260102-0304.json');
  });
});

describe('exportToFile', () => {
  it('produces pretty JSON that parses back to the export bundle', async () => {
    const repos = await makeRepos();
    await repos.replaceAll(bundle());
    const blob = await exportToFile(repos);
    expect(blob.type).toBe('application/json');
    const text = await readBlobText(blob);
    expect(text).toContain('\n  ');
    expect(JSON.parse(text)).toMatchObject({ app: 'hypercycling', schemaVersion: 1 });
  });
  it('never writes Spotify tokens into the exported file', async () => {
    const repos = await makeRepos();
    const b = bundle();
    await repos.replaceAll({
      ...b,
      settings: {
        ...DEFAULT_SETTINGS,
        spotify: { clientId: 'cid', accessToken: 'AT-secret', refreshToken: 'RT-secret', expiresAt: 5 },
      },
    });
    const text = await readBlobText(await exportToFile(repos));
    expect(text).not.toContain('secret');
    expect(JSON.parse(text).settings.spotify).toEqual({ clientId: 'cid' });
    // the stored copy keeps its tokens: only the file is scrubbed
    expect((await repos.settings.get())?.spotify?.refreshToken).toBe('RT-secret');
  });
});

describe('ride recordings in a backup', () => {
  it('travel to another device in packed form', async () => {
    const from = await makeRepos();
    await from.replaceAll({ ...bundle(), rides: [ride('r1'), ride('r2', 300)] });
    const exported = await exportToFile(from);
    const written = JSON.parse(await readBlobText(exported)) as {
      rides: { samples: { heartRate: unknown } }[];
    };
    expect(written.rides[0]?.samples.heartRate).toBe('130,131,132');
    const to = await makeRepos();
    expect(await importFromFile(to, exported, { download: vi.fn() })).toEqual({ ok: true });
    expect(await to.rides.list()).toEqual([ride('r1'), ride('r2', 300)]);
  });

  it('stay on the device when the file is from an older build', async () => {
    const repos = await makeRepos();
    await repos.rides.put(ride('mine'));
    const old = bundle();
    delete old.rides;
    expect(await importFromFile(repos, file(old), { download: vi.fn() })).toEqual({ ok: true });
    expect(await repos.rides.list()).toEqual([ride('mine')]);
  });
});

describe('importFromFile', () => {
  it('keeps the GetSongBPM key typed on this device (exports leave it out)', async () => {
    const repos = await makeRepos();
    await repos.replaceAll({
      ...bundle(),
      settings: { ...DEFAULT_SETTINGS, getSongBpmKey: 'LOCAL-KEY' },
    });
    const exported = await exportToFile(repos);
    expect(await readBlobText(exported)).not.toContain('LOCAL-KEY');
    const r = await importFromFile(repos, exported, { download: vi.fn() });
    expect(r.ok).toBe(true);
    expect((await repos.settings.get())?.getSongBpmKey).toBe('LOCAL-KEY');
  });
  it('does not invent a key when there is none', async () => {
    const repos = await makeRepos();
    await repos.replaceAll({ ...bundle(), settings: DEFAULT_SETTINGS });
    const exported = await exportToFile(repos);
    await importFromFile(repos, exported, { download: vi.fn() });
    expect((await repos.settings.get())?.getSongBpmKey).toBeUndefined();
  });
  it('rejects bad files with a reason, leaves data untouched, downloads nothing', async () => {
    const repos = await makeRepos();
    await repos.players.put({ id: 'old', name: 'Old', ftp: 200 });
    const download = vi.fn();
    const bad: unknown[] = ['not json', { app: 'other' }, { app: 'hypercycling', schemaVersion: 9 }];
    const reasons = [];
    for (const b of bad) {
      const r = await importFromFile(repos, file(b), { download });
      expect(r.ok).toBe(false);
      if (!r.ok) reasons.push(r.reason);
    }
    expect(reasons).toEqual(['notJson', 'wrongApp', 'unsupportedVersion']);
    expect(download).not.toHaveBeenCalled();
    expect((await repos.players.list()).map((p) => p.id)).toEqual(['old']);
  });

  it('accepts the workout block budget and rejects backups over it before replacing data', async () => {
    const repos = await makeRepos();
    const download = vi.fn();
    const w = workout('intervals');
    w.musicCues = [];
    w.blocks = [
      {
        kind: 'repeat',
        id: 'interval',
        times: 2,
        blocks: Array.from({ length: 2000 }, (_, i) => ({
          kind: 'steady',
          id: `block-${i}`,
          durationSec: 5,
          intensity: { effort: 4 },
        })),
      },
    ];
    expect(await importFromFile(repos, file({ ...bundle(), workouts: [w] }), { download })).toEqual({
      ok: true,
    });
    w.blocks.push({ kind: 'steady', id: 'extra', durationSec: 5, intensity: { effort: 4 } });
    expect(
      await importFromFile(repos, file({ ...bundle(), workouts: [w] }), { download }),
    ).toMatchObject({
      ok: false,
      reason: 'invalid',
      details: expect.stringContaining('workouts.0.blocks'),
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect((await repos.workouts.get(w.id))?.blocks).toHaveLength(1);
  });

  it('downloads a backup of the current data before replacing it', async () => {
    const repos = await makeRepos();
    await repos.players.put({ id: 'old', name: 'Old', ftp: 200 });
    let seenAtDownload: string[] = [];
    const download = vi.fn(async (blob: Blob, name: string) => {
      seenAtDownload = (await repos.players.list()).map((p) => p.id);
      expect(name).toMatch(/^hypercycling-backup-\d{8}-\d{4}\.json$/);
      expect(JSON.parse(await readBlobText(blob)).players.map((p: { id: string }) => p.id)).toEqual(['old']);
    });
    const b = bundle();
    const r = await importFromFile(repos, file(b), { download });
    expect(r).toEqual({ ok: true });
    expect(download).toHaveBeenCalledTimes(1);
    expect(seenAtDownload).toEqual(['old']);
    expect((await repos.players.list()).map((p) => p.id)).toEqual(b.players.map((p) => p.id).sort());
  });

  it('does not download when no download hook is given (server makes the backup)', async () => {
    const repos = await makeRepos();
    const r = await importFromFile(repos, file(bundle()), { download: undefined });
    expect(r).toEqual({ ok: true });
  });

  it('reports a failed replace instead of throwing', async () => {
    const repos = await makeRepos();
    repos.replaceAll = () => Promise.reject(new Error('disk on fire'));
    const r = await importFromFile(repos, file(bundle()));
    expect(r).toEqual({ ok: false, reason: 'failed', details: 'disk on fire' });
  });
});
