import { useEffect, useState } from 'react';
import { createRhythmTracker, type RhythmState } from '../../domain/cadence-coach';
import type { Segment } from '../../domain/segments';
import type { RideRecorder } from './ride-recorder';

/** How often the recording is read for new seconds; the score changes once a second at most. */
export const RHYTHM_POLL_MS = 500;

/**
 * The live rhythm of a cadence-coach ride (time in the band, current and best streak), taken from
 * the ride recording itself: every recorded second goes through the same tracker the summary uses,
 * so the number on the HUD is the number shown afterwards. Null while `enabled` is false.
 */
export function useRhythmLive(
  recorder: RideRecorder,
  segments: readonly Segment[],
  enabled: boolean,
  pollMs: number = RHYTHM_POLL_MS,
): RhythmState | null {
  const [state, setState] = useState<RhythmState | null>(null);
  useEffect(() => {
    if (!enabled) return undefined;
    const tracker = createRhythmTracker();
    let fed = 0;
    const tick = (): void => {
      const { cadence, segmentIndex } = recorder.data().samples;
      if (cadence.length === fed) return;
      for (; fed < cadence.length; fed++) {
        tracker.push(cadence[fed] ?? null, segments[segmentIndex[fed] ?? -1]?.rpm);
      }
      setState(tracker.state());
    };
    tick();
    const id = setInterval(tick, pollMs);
    return () => clearInterval(id);
  }, [recorder, segments, enabled, pollMs]);
  return enabled ? state : null;
}
