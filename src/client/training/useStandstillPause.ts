import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { isSprint } from '../../domain/erg';
import type { RideEventKind } from '../../domain/ride';
import type { Segment } from '../../domain/segments';
import type { EngineStatus } from '../../domain/session-engine';
import { isShortAttack } from './hud/v4/sprint';
import { useSessionStore } from './session-store';

/** No cadence and no power for this long pause the ride. */
export const STANDSTILL_PAUSE_MS = 10_000;
const CHECK_MS = 500;

/** A sprint is ridden the rider's own way (a pause before the kick included): it never pauses. */
export function pausesAtStandstill(
  segment: Pick<Segment, 'durationSec' | 'effortStart' | 'effortEnd' | 'label'> | undefined,
): boolean {
  return segment !== undefined && !isSprint(segment) && !isShortAttack(segment);
}

interface StandstillInput {
  status: EngineStatus;
  /** Measured cadence; null = no source or no signal, which is never a standstill. */
  cadenceRpm: number | null;
  /** Watts as the trainer sent them, also at 0 rpm; null = none. */
  readRawPowerW: () => number | null;
  /** This moment of the ride may pause (see `pausesAtStandstill`; not in a group). */
  allowed: boolean;
  /** A question is open: the ride must not start again behind it. */
  hold: boolean;
  pauseReasonRef: MutableRefObject<RideEventKind | null>;
}

export interface StandstillPause {
  /** The ride is paused because the rider stopped pedalling. */
  paused: boolean;
  /** The same, readable outside a render. */
  pausedRef: Readonly<MutableRefObject<boolean>>;
  /** Something else owns the pause from now on: pedalling no longer ends it. */
  release: () => void;
}

/**
 * Pauses the ride when the rider stops pedalling for about 10 s and resumes it when they pedal
 * again. It needs a turn of the cranks first, and again after every such pause: a trainer that
 * always reports 0 rpm never pauses the ride, and a ride resumed by hand is not paused at once.
 */
export function useStandstillPause({
  status,
  cadenceRpm,
  readRawPowerW,
  allowed,
  hold,
  pauseReasonRef,
}: StandstillInput): StandstillPause {
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const pedalled = useRef(false);
  const pedalling = cadenceRpm !== null && cadenceRpm > 0;
  const still = cadenceRpm === 0;

  // The store changes every frame while riding: React is told only when the flag flips.
  const release = useCallback(() => {
    if (!pausedRef.current) return;
    pausedRef.current = false;
    setPaused(false);
  }, []);
  // Resumed (by pedalling, the card, Space) or ended.
  useEffect(
    () =>
      useSessionStore.subscribe((s) => {
        if (s.state.status !== 'paused') release();
      }),
    [release],
  );

  useEffect(() => {
    if (pedalling) pedalled.current = true;
  }, [pedalling]);

  useEffect(() => {
    if (status === 'paused' && pedalling && !hold && pausedRef.current) {
      useSessionStore.getState().resume();
    }
  }, [status, pedalling, hold]);

  useEffect(() => {
    if (status !== 'running' || !still || !allowed) return;
    let since = Date.now();
    const id = setInterval(() => {
      // Watts at 0 rpm: the cadence dropped out, the rider is still pedalling.
      if ((readRawPowerW() ?? 0) > 0) since = Date.now();
      if (Date.now() - since < STANDSTILL_PAUSE_MS) return;
      const session = useSessionStore.getState();
      if (session.state.status !== 'running' || !pedalled.current) return;
      pedalled.current = false;
      pauseReasonRef.current = 'autoPause';
      session.pause();
      pausedRef.current = true;
      setPaused(true);
    }, CHECK_MS);
    return () => clearInterval(id);
  }, [status, still, allowed, readRawPowerW, pauseReasonRef]);

  return { paused, pausedRef, release };
}
