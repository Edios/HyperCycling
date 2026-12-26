import { create } from 'zustand';
import { readCompat, removeCompat } from '../data/storage-compat';
import { upgradeWithConfig } from '../../domain/legacy';
import type { PlanSlot } from '../../domain/plan';
import type { RideRecord } from '../../domain/ride';
import type { Player } from '../../domain/player';
import type { SessionConfig } from '../../domain/settings';
import type { Workout } from '../../domain/workout';

export interface LastResult {
  workout: Workout;
  /** Time really ridden, skipped blocks left out. */
  riddenSec: number;
  /** Position in the workout where the ride ended; absent in results kept by older versions. */
  reachedSec?: number;
  completed: boolean;
  config: SessionConfig;
  players: Player[];
  startedAt: string;
  plan?: { planId: string; week: number; slot: PlanSlot; cycle?: number };
  /** Built-in Experience that was ridden (its title and chapters show on the summary). */
  experienceId?: string;
  /** Plan whose optional easy ride this was; it is not a session of that plan. */
  extraOf?: string;
  /** Smart trainer execution score (D21): time-weighted total and each block's result. */
  execution?: { total: number; blocks: { segmentIndex: number; score: number; met: boolean }[] };
  /** Id the session log is saved under (the ride record shares it). */
  logId?: string;
  /** The recorded ride (T6), when a trainer or a strap sent data. */
  ride?: RideRecord;
  /** True when read back from session storage after a reload: it was already logged and counted. */
  restored?: true;
}

interface LastResultStore {
  result?: LastResult;
  set(r: LastResult): void;
  clear(): void;
}

const STORAGE_KEY = 'hypercycling.lastResult';

function isStored(v: unknown): v is LastResult {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r['workout'] === 'object' &&
    r['workout'] !== null &&
    typeof r['riddenSec'] === 'number' &&
    typeof r['completed'] === 'boolean' &&
    typeof r['config'] === 'object' &&
    r['config'] !== null &&
    Array.isArray(r['players']) &&
    typeof r['startedAt'] === 'string'
  );
}

/** The result a reload would otherwise lose; undefined when nothing valid is stored. */
export function loadStoredResult(): LastResult | undefined {
  try {
    const raw = readCompat(sessionStorage, STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = upgradeWithConfig(JSON.parse(raw));
    return isStored(parsed) ? { ...parsed, restored: true } : undefined;
  } catch {
    return undefined;
  }
}

function storeResult(r: LastResult): void {
  try {
    const plain: LastResult = { ...r };
    delete plain.restored;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(plain));
  } catch (err) {
    console.warn('Keeping the last result for a reload failed', err);
  }
}

export function clearStoredResult(): void {
  try {
    removeCompat(sessionStorage, STORAGE_KEY);
  } catch {
    // Storage may be blocked; the summary then simply does not survive a reload.
  }
}

/**
 * Hand-over from the training screen to the summary screen. It is also kept in session storage so
 * a reload of the summary page still shows the result and the FTP test card.
 */
export const useLastResult = create<LastResultStore>((set) => ({
  result: loadStoredResult(),
  set: (result) => {
    storeResult(result);
    set({ result });
  },
  clear: () => {
    clearStoredResult();
    set({ result: undefined });
  },
}));
