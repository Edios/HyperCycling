import oldExport from '../domain/__fixtures__/export-before-rename.json';
import { DEFAULT_EFFORT_TABLE } from '../domain/effort';

/** Test data: an export file and stored rows as a build from before the renames wrote them. */
export const oldFile = {
  ...oldExport,
  settings: { ...oldExport.settings, effortTable: DEFAULT_EFFORT_TABLE },
};
export const oldFileText = JSON.stringify(oldFile);

export const oldSettings = oldFile.settings;
export const oldLog = oldFile.sessionLogs[0]!;
export const oldActiveSession = {
  workoutId: 'w1',
  config: oldLog.config,
  snapshot: { segmentIndex: 0, workoutElapsedSec: 10, status: 'paused' },
  savedAt: '2026-05-01T09:10:00.000Z',
};

/** What every reader must return for the rows above. */
export const upgradedSettings = {
  worldQuality: 'low',
  worldScene: 'road',
  lastSession: { background: 'world' },
  rideMemory: { knob: { background: 'world', world: 'scenes' } },
};
