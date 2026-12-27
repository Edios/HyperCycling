import { useCallback, useEffect, useState } from 'react';
import type { Player } from '../../domain/player';
import { getRepositories } from '../data/repositories';

export interface MePlayer {
  /** Undefined until loaded, and when no player is marked as "me". */
  me: Player | undefined;
  loaded: boolean;
  /** Stores the new FTP on the "me" player; resolves false when there is none or the write failed. */
  saveFtp: (ftp: number) => Promise<boolean>;
  /** Stores a change of the "me" player (FTP, weight, max heart rate); false when there is none. */
  saveMe: (patch: Partial<Pick<Player, 'ftp' | 'weightKg' | 'hrMax'>>) => Promise<boolean>;
}

/** The player marked `isMe`, whose FTP the settings screen shows and edits. */
export function useMePlayer(): MePlayer {
  const [state, setState] = useState<{ me: Player | undefined; loaded: boolean }>({
    me: undefined,
    loaded: false,
  });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let me: Player | undefined;
      try {
        const repos = await getRepositories();
        me = (await repos.players.list()).find((p) => p.isMe);
      } catch (err) {
        console.warn('Loading players failed', err);
      }
      if (!cancelled) setState({ me, loaded: true });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveMe = useCallback(
    async (patch: Partial<Pick<Player, 'ftp' | 'weightKg' | 'hrMax'>>): Promise<boolean> => {
      const me = state.me;
      if (!me) return false;
      const next: Player = { ...me, ...patch };
      // Callers pass an FTP only when the rider gave it, so it is no placeholder any more.
      if (patch.ftp !== undefined) delete next.ftpGuess;
      // An emptied optional field is removed, not stored as undefined.
      for (const key of ['weightKg', 'hrMax'] as const) {
        if (key in patch && patch[key] === undefined) delete next[key];
      }
      try {
        const repos = await getRepositories();
        await repos.players.put(next);
      } catch (err) {
        console.warn('Saving my data failed', err);
        return false;
      }
      setState({ me: next, loaded: true });
      return true;
    },
    [state.me],
  );
  const saveFtp = useCallback((ftp: number) => saveMe({ ftp }), [saveMe]);

  return { me: state.me, loaded: state.loaded, saveFtp, saveMe };
}
