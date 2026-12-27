import { useState } from 'react';
import { bikeOf } from '../../domain/bike';
import type { SessionConfig } from '../../domain/settings';
import { useSettings } from '../data/useSettings';
import { useDeviceStore, useDevicesState } from '../devices/useDevices';
import { asSessionConfig, editMemories, rememberedRide } from '../setup/ride-memory';
import { flagEnabled } from '../world/flags';
import { useSave } from './save';

const FALLBACK_SESSION: SessionConfig = {
  background: 'basic',
  hud: 'solo',
  playerIds: [],
  music: true,
};

/** The choices the next ride starts with (background, layout, music) and how to change them. */
export function useRideDefaults() {
  const save = useSave();
  const { settings } = useSettings();
  // The defaults shown are what the current bike opens with; a connected trainer is the bike, as on
  // the setup screen.
  const devices = useDevicesState(useDeviceStore());
  const bike = devices.trainer.status === 'connected' ? 'smart' : bikeOf(settings);
  // Without a ride yet the new HUD opens the World, as the setup does (P10).
  const [newHud] = useState(() => flagEnabled('tabliczka'));
  const last = asSessionConfig(
    rememberedRide(settings, bike) ?? {
      ...FALLBACK_SESSION,
      ...(newHud ? { background: 'world' as const } : {}),
    },
  );
  /** A default changed here is the newest choice: every bike's remembered ride takes it. */
  const saveDefaults = (patch: Partial<SessionConfig>): void => {
    const memories = editMemories(settings.rideMemory, (ride) => Object.assign(ride, patch));
    void save({
      lastSession: { ...last, ...patch },
      ...(memories ? { rideMemory: memories } : {}),
    });
  };
  return { last, newHud, saveDefaults };
}
