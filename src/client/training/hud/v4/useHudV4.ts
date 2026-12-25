import { useEffect, useState } from 'react';
import type { HudV4 } from './HudV4';

/**
 * The new HUD (flag `tabliczka`), loaded only when a ride can show it. Null until it is there, so
 * the ride keeps the old HUD meanwhile, and for good if the file does not load. Not React.lazy: the
 * ride must never show an empty HUD, and a Suspense reveal waits for a timer.
 */
export function useHudV4(wanted: boolean): typeof HudV4 | null {
  const [hud, setHud] = useState<{ Hud: typeof HudV4 } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let alive = true;
    import('./HudV4').then(
      (m) => {
        if (alive) setHud({ Hud: m.HudV4 });
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [wanted]);
  return hud?.Hud ?? null;
}
