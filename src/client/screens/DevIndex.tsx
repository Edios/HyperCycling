import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDevT } from './dev-strings';
import { MUSIC_CLOCK_KEY } from '../world/flags';

/** The old demo ride list (rides with demo players): only for dev builds and `?dev`. */
const DevHome = lazy(() => import('./DevHome').then((m) => ({ default: m.DevHome })));

function readFlag(): boolean {
  try {
    return localStorage.getItem(MUSIC_CLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * /dev on every build, the deployed app included: the developer previews of the World and
 * Experience work, reachable by address only (no menu entry). Nothing here reads or writes rider
 * data; the only switch is the experimental music clock flag of this device.
 */
export function DevIndex({ withRides }: { withRides: boolean }) {
  const dt = useDevT();
  const [clock, setClock] = useState(readFlag);
  const toggleClock = (on: boolean): void => {
    try {
      if (on) localStorage.setItem(MUSIC_CLOCK_KEY, '1');
      else localStorage.removeItem(MUSIC_CLOCK_KEY);
    } catch {
      // storage blocked: the flag stays as it was
    }
    setClock(readFlag());
  };
  return (
    <main
      data-testid="dev-index"
      style={{
        minHeight: '100vh',
        padding: '16px clamp(12px, 4vw, 40px) 40px',
        background: '#05070d',
        color: '#dfe3ee',
        font: '15px/1.55 system-ui, sans-serif',
      }}
    >
      <p
        data-testid="dev-badge"
        style={{
          display: 'inline-block',
          margin: 0,
          padding: '2px 8px',
          border: '1px solid #ffd36b',
          color: '#ffd36b',
          borderRadius: 4,
          fontSize: 12,
          letterSpacing: 1,
        }}
      >
        {dt('index.badge')}
      </p>
      <h1 style={{ margin: '8px 0 4px' }}>{dt('index.title')}</h1>
      <p style={{ margin: 0, color: '#9aa3b8', maxWidth: '65ch' }}>{dt('index.note')}</p>

      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 18, maxWidth: '70ch' }}>
        <li>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>
            <Link to="/dev/world" style={{ color: '#7fe7ff' }} data-testid="dev-link-world">
              {dt('index.world')}
            </Link>
          </h2>
          <p style={{ margin: 0 }}>{dt('index.worldHow')}</p>
          <p style={{ margin: '4px 0 0' }}>
            <Link to="/dev/world?music=1" style={{ color: '#7fe7ff' }}>
              {dt('index.worldMusic')}
            </Link>
          </p>
          <p style={{ margin: '4px 0 0', color: '#9aa3b8' }}>{dt('index.worldParams')}</p>
        </li>
        <li>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{dt('index.clock')}</h2>
          <p style={{ margin: 0 }}>{dt('index.clockHow')}</p>
          <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input
              type="checkbox"
              data-testid="dev-music-clock"
              checked={clock}
              onChange={(e) => toggleClock(e.target.checked)}
            />
            {dt('index.clockToggle')}
          </label>
        </li>
        <li>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>
            <Link to="/dev/cue" style={{ color: '#7fe7ff' }} data-testid="dev-link-cue">
              {dt('index.cue')}
            </Link>
          </h2>
          <p style={{ margin: 0 }}>{dt('index.cueHow')}</p>
        </li>
      </ul>

      {withRides ? (
        <Suspense fallback={null}>
          <DevHome />
        </Suspense>
      ) : null}
    </main>
  );
}
