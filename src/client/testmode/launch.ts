/**
 * Prepares the demo profile for a scenario and returns the URL of its setup screen. Runs only in
 * test mode: every write below lands in the demo profile's own database and storage.
 */
import { ownTrackRecord } from '../../domain/soundtrack-own';
import type { CatalogTrack } from '../../domain/soundtrack-catalog';
import { builtinWorkouts } from '../data/builtin';
import { getRepositories } from '../data/repositories';
import { loadSoundtrackCatalog } from '../data/soundtrack-catalog';
import { updateSettings } from '../data/useSettings';
import { sharedDeviceStore, type DeviceKind } from '../devices/device-store';
import { loadSoundtrackPrefs, saveSoundtrackPrefs } from '../soundtrack/prefs';
import { forgetPlan, keepPlan, matchMusic } from '../soundtrack/session';
import { loadOwnTracks, resetOwnTracksForTests } from '../soundtrack/own-tracks';
import { isTestMode } from './test-mode';
import { DEMO_PLAYERS, scenarioSetupUrl, type Scenario } from './scenarios';

const DEVICE_KINDS: readonly DeviceKind[] = ['trainer', 'hr'];
/** How many catalogue songs become the demo rider's "own" songs. */
const OWN_SONGS = 12;

export class NotInTestModeError extends Error {
  constructor() {
    super('Scenarios run only in test mode');
    this.name = 'NotInTestModeError';
  }
}

async function seedPlayers(): Promise<void> {
  const repos = await getRepositories();
  for (const p of DEMO_PLAYERS) await repos.players.put(p);
}

/** Connects the scenario's simulated devices and lets go of the others. */
async function setDevices(wanted: readonly DeviceKind[]): Promise<void> {
  const store = sharedDeviceStore();
  for (const kind of DEVICE_KINDS) {
    const status = store.getState()[kind].status;
    const on = status === 'connected' || status === 'connecting' || status === 'reconnecting';
    if (wanted.includes(kind) && !on) await store.connect(kind);
    if (!wanted.includes(kind) && on) store.disconnect(kind);
  }
}

function playable(t: CatalogTrack): t is CatalogTrack & { bpm: number } {
  return t.bpm !== undefined && t.youtube.length > 0;
}

/** A dozen catalogue songs saved as the demo rider's own songs (once). */
async function seedOwnSongs(catalog: readonly CatalogTrack[]): Promise<void> {
  const repos = await getRepositories();
  const now = new Date();
  const songs = catalog.filter(playable).slice(0, OWN_SONGS);
  for (const t of songs) {
    const yt = t.youtube[0]!;
    await repos.ownTracks.put(
      ownTrackRecord(
        {
          youtubeId: yt.id,
          title: t.title,
          artist: t.artist,
          bpm: Math.round(t.bpm),
          durationSec: yt.durationSec ?? t.durationSec,
        },
        now,
      ),
    );
  }
  // The list in memory is read again with the new songs.
  resetOwnTracksForTests();
  await loadOwnTracks();
}

/** A video for the YouTube background: the first catalogue song's main upload. */
function sampleVideoUrl(catalog: readonly CatalogTrack[]): string {
  const id = catalog.find((t) => t.youtube.length > 0)?.youtube[0]?.id ?? 'dQw4w9WgXcQ';
  return `https://www.youtube.com/watch?v=${id}`;
}

/**
 * Sets the demo profile up for the scenario (riders, bike, layout, devices, music) and returns
 * the path of its setup screen. Throws outside test mode, so it can never write the rider's data.
 */
export async function prepareScenario(s: Scenario): Promise<string> {
  if (!isTestMode()) throw new NotInTestModeError();
  await seedPlayers();
  const needsCatalog = s.music !== 'none' || s.session.background === 'youtube';
  const catalog = needsCatalog ? await loadSoundtrackCatalog() : [];
  const session =
    s.session.background === 'youtube'
      ? { ...s.session, youtubeUrl: sampleVideoUrl(catalog) }
      : s.session;
  await updateSettings({ ...s.settings, lastSession: session });
  await setDevices(s.devices);
  const workout = builtinWorkouts.find((w) => w.id === s.workoutId);
  if (workout) {
    // Each run matches afresh: a plan from an earlier run would hide a matching problem.
    await forgetPlan(workout.id);
    if (s.music === 'ownSongs') {
      await seedOwnSongs(catalog);
      saveSoundtrackPrefs({ ...loadSoundtrackPrefs(), includeLibrary: true, ownShare: 'most' });
    }
    if (s.music !== 'none' && (await matchMusic(workout))) await keepPlan(workout.id);
  }
  return scenarioSetupUrl(s);
}
