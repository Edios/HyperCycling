import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { requestRideNow } from './ride-again';
import { primeSound } from './sound';

/**
 * "Ride", the same everywhere: straight to the countdown (a group: to the waiting room) with this
 * bike's last settings. It goes through the setup address, which starts the ride by itself unless
 * something is missing (a trainer, an FTP, the bike) and then stays to ask for it. Call it inside
 * the press: the sound can only be unlocked there.
 */
export function useRideNow(): (setupUrl: string, workoutId: string) => void {
  const navigate = useNavigate();
  return useCallback(
    (setupUrl, workoutId) => {
      primeSound();
      requestRideNow(workoutId);
      void navigate(setupUrl);
    },
    [navigate],
  );
}
