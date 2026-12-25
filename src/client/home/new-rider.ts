import { useEffect, useState } from 'react';
import type { Settings } from '../../domain/settings';
import { getRepositories } from '../data/repositories';
import { didSettingsLoadFail, useSettings } from '../data/useSettings';

/**
 * Whether the settings alone already show that the app has been used: the bike was answered or
 * changed, a ride was set up or a plan chosen. Profiles from before the bike question count too
 * (no stored resistance mode), so nobody who was here before is asked it again.
 */
export function settingsShowUse(s: Settings): boolean {
  return (
    s.bikeSetupDone === true ||
    s.rideMemory !== undefined ||
    s.lastSession !== undefined ||
    s.activePlanId !== undefined ||
    s.resistanceMode !== 'knob' ||
    s.equipment.showsWatts
  );
}

/**
 * True for a first visit (no sign of use in the settings, no people, no rides), undefined while
 * that is being read. Decided once: what the first visit itself stores does not change it.
 */
export function useNewRider(): boolean | undefined {
  const { settings, loaded } = useSettings();
  const [fresh, setFresh] = useState<boolean>();
  const used = loaded && (didSettingsLoadFail() || settingsShowUse(settings));
  const unknown = loaded && !used && fresh === undefined;

  useEffect(() => {
    if (!unknown) return undefined;
    let live = true;
    void (async () => {
      let answer = false; // unreadable storage: never ask
      try {
        const repos = await getRepositories();
        const [players, logs] = await Promise.all([repos.players.list(), repos.sessionLogs.list()]);
        answer = players.length === 0 && logs.length === 0;
      } catch (err) {
        console.warn('Checking for a first visit failed', err);
      }
      if (live) setFresh(answer);
    })();
    return () => {
      live = false;
    };
  }, [unknown]);

  if (fresh !== undefined) return fresh;
  return used ? false : undefined;
}
