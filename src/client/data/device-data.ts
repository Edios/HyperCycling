import { PREFIX, readCompat } from './storage-compat';

/**
 * The rider's work that lives in this browser only, outside the repositories: the screen layouts
 * and the song library with its typed tempos. An export carries it in an extra `device` section.
 * Older builds (and the local server) ignore that section, and a file without it changes nothing.
 */
const KEYS = {
  hudLayouts: `${PREFIX}hudLayouts`,
  songLibrary: `${PREFIX}library.songs`,
} as const;

export type DeviceData = Partial<Record<keyof typeof KEYS, string>>;

const NAMES = Object.keys(KEYS) as (keyof typeof KEYS)[];

/** The stored texts, or undefined when there are none. */
export function readDeviceData(storage: Storage = localStorage): DeviceData | undefined {
  const data: DeviceData = {};
  for (const name of NAMES) {
    const value = readCompat(storage, KEYS[name]);
    if (value !== null) data[name] = value;
  }
  return Object.keys(data).length > 0 ? data : undefined;
}

/**
 * Restores the section of an export file (the whole file, already validated). What it does not
 * carry stays as it is; the readers of both keys drop anything they cannot use.
 */
export function writeDeviceData(file: string, storage: Storage = localStorage): void {
  const { device } = JSON.parse(file) as { device?: Record<string, unknown> | null };
  for (const name of NAMES) {
    const value = device?.[name];
    if (typeof value !== 'string') continue;
    try {
      storage.setItem(KEYS[name], value);
    } catch (err) {
      console.warn(`Restoring ${name} failed`, err);
    }
  }
}
