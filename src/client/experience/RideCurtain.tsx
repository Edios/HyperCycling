import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { rideNowRequested } from '../training/ride-again';
import { dropCurtain, useCurtain, type Curtain } from './ride-curtain';
import styles from './RideCurtain.module.css';

/** Also the length of the fade in the CSS. */
const FADE_MS = 450;
/** The picture never stays longer than this, whatever happened under it. */
const HOLD_MAX_MS = 1200;
const CHECK_MS = 50;

export function RideCurtain() {
  const curtain = useCurtain();
  return curtain ? <Picture curtain={curtain} /> : null;
}

function Picture({ curtain }: { curtain: Curtain }) {
  const { pathname } = useLocation();
  const [leaving, setLeaving] = useState(false);

  // The ride is open, or the setup decided to stay (something is missing): show what is there.
  useEffect(() => {
    const open = (): boolean =>
      pathname === '/train' ||
      (pathname.startsWith('/setup/') && !rideNowRequested(curtain.workoutId));
    const id = setInterval(() => {
      if (open()) setLeaving(true);
    }, CHECK_MS);
    return () => clearInterval(id);
  }, [pathname, curtain]);
  useEffect(() => {
    const id = setTimeout(() => setLeaving(true), HOLD_MAX_MS);
    return () => clearTimeout(id);
  }, [curtain]);
  useEffect(() => {
    if (!leaving) return undefined;
    const id = setTimeout(dropCurtain, FADE_MS);
    return () => clearTimeout(id);
  }, [leaving]);

  return (
    <div
      className={styles.curtain}
      data-leaving={leaving}
      data-testid="ride-curtain"
      aria-hidden="true"
    >
      <img src={curtain.picture} alt="" />
    </div>
  );
}
