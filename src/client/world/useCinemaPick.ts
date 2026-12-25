import { useCallback, useEffect, useRef, useState } from 'react';
import { forgetCinemaPick, readCinemaPick, saveCinemaPick } from './cinema';
import { pickCinema } from './cinema-benchmark';

/** The screen settles first; the measurement then runs beside it. */
const SETTLE_MS = 600;

/**
 * Setup of an Experience: decides once per device whether "Auto" means Cinematic. `stop()` (Start
 * calls it first) and leaving the screen end the measurement at once; the ride then is Light and the
 * next visit measures again. `again()` forgets the answer and measures anew.
 */
export function useCinemaPick(active: boolean): {
  cinema: boolean | undefined;
  /** The measurement ended and could tell nothing: stop saying it is being checked. */
  noAnswer: boolean;
  again(): void;
  stop(): void;
} {
  const stopRef = useRef<() => void>(() => undefined);
  const [cinema, setCinema] = useState(() => readCinemaPick()?.cinema);
  const [round, setRound] = useState(0);
  const [noAnswer, setNoAnswer] = useState(false);
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    let stop: (() => void) | undefined;
    const timer = setTimeout(() => {
      const run = pickCinema(readCinemaPick());
      stop = run.stop;
      void run.done.then((pick) => {
        if (!live) return;
        setNoAnswer(!pick);
        if (!pick) return;
        saveCinemaPick(pick);
        setCinema(pick.cinema);
      });
    }, SETTLE_MS);
    const end = (): void => {
      live = false;
      clearTimeout(timer);
      stop?.();
    };
    stopRef.current = end;
    return end;
  }, [active, round]);
  const again = useCallback((): void => {
    forgetCinemaPick();
    setCinema(undefined);
    setNoAnswer(false);
    setRound((n) => n + 1);
  }, []);
  const stop = useCallback((): void => stopRef.current(), []);
  return { cinema, noAnswer, again, stop };
}
