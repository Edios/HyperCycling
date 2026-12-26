import { useEffect, useState } from 'react';
import type { Player } from '../../domain/player';
import { getRepositories } from '../data/repositories';
import { useSessionStore } from './session-store';

const same = (a: Player, b: Player): boolean =>
  a.name === b.name && a.ftp === b.ftp && a.hrMax === b.hrMax && a.isMe === b.isMe;

/** Whose FTP and max heart rate the trainer and the strap ride by. */
export function trainerRiderOf(
  players: readonly Player[],
  me: Player | undefined,
): Player | undefined {
  return players[0] ?? me;
}

/**
 * The rider on the smart trainer: the one picked for the ride, in a group the first of them (the
 * ride lets them choose another), and "me" only when nobody is picked. The ride's riders are read
 * again as the screen opens, so "Ride again" or a resumed ride uses an FTP saved in between.
 */
export function useTrainerRider(players: readonly Player[]): {
  rider: Player | undefined;
  /** False until the stored riders were read: a missing rider may still turn up as "me". */
  loaded: boolean;
} {
  const [state, setState] = useState<{ me: Player | undefined; loaded: boolean }>({
    me: undefined,
    loaded: false,
  });

  useEffect(() => {
    let live = true;
    void (async () => {
      let stored: Player[] = [];
      try {
        stored = await (await getRepositories()).players.list();
      } catch (err) {
        console.warn('Loading players failed', err);
      }
      if (!live) return;
      setState({ me: stored.find((p) => p.isMe), loaded: true });
      const { runtime, setPlayers } = useSessionStore.getState();
      const riding = runtime?.players ?? [];
      const fresh = riding.map((p) => {
        const now = stored.find((s) => s.id === p.id);
        return now && !same(now, p) ? now : p;
      });
      if (fresh.some((p, i) => p !== riding[i])) setPlayers(fresh);
    })();
    return () => {
      live = false;
    };
  }, []);

  return { rider: trainerRiderOf(players, state.me), loaded: state.loaded };
}
