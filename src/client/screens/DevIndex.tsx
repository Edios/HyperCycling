import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDevT } from './dev-strings';
import { FLAG_KEYS, setFlag, type WorldFlag } from '../world/flags';

/** The old demo ride list (rides with demo players): only for dev builds and `?dev`. */
const DevHome = lazy(() => import('./DevHome').then((m) => ({ default: m.DevHome })));

function readFlag(flag: WorldFlag): boolean {
  try {
    return localStorage.getItem(FLAG_KEYS[flag]) === '1';
  } catch {
    return false;
  }
}

/**
 * /dev on every build, the deployed app included: the developer previews of the World and
 * Experience work, reachable by address only (no menu entry). Nothing here reads or writes rider
 * data; the only switches are the experimental World flags of this device.
 */
export function DevIndex({ withRides }: { withRides: boolean }) {
  const dt = useDevT();
  const [flags, setFlags] = useState(() => ({
    musicClock: readFlag('musicClock'),
    sceneKit: readFlag('sceneKit'),
    pustynia: readFlag('pustynia'),
    tabliczka: readFlag('tabliczka'),
  }));
  const toggle = (flag: WorldFlag, on: boolean): void => {
    setFlag(flag, on);
    setFlags((f) => ({ ...f, [flag]: readFlag(flag) }));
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
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{dt('index.hud')}</h2>
          <p style={{ margin: 0 }}>{dt('index.hudHow')}</p>
          <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input
              type="checkbox"
              data-testid="dev-hud-flag"
              checked={flags.tabliczka}
              onChange={(e) => toggle('tabliczka', e.target.checked)}
            />
            {dt('index.hudToggle')}
          </label>
          <p style={{ margin: '6px 0 0', display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            {(
              [
                ['bike=knob', 'index.hudKnob'],
                ['bike=power', 'index.hudPower'],
                ['bike=power&riders=5', 'index.hudGroup'],
                ['bike=trainer', 'index.hudTrainer'],
              ] as const
            ).map(([q, key]) => (
              <Link
                key={q}
                to={`/dev/hud?${q}`}
                style={{ color: '#7fe7ff' }}
                data-testid={`dev-hud-${q}`}
              >
                {dt(key)}
              </Link>
            ))}
          </p>
        </li>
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
              checked={flags.musicClock}
              onChange={(e) => toggle('musicClock', e.target.checked)}
            />
            {dt('index.clockToggle')}
          </label>
        </li>
        <li>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{dt('index.kit')}</h2>
          <p style={{ margin: 0 }}>{dt('index.kitHow')}</p>
          <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input
              type="checkbox"
              data-testid="dev-scene-kit-flag"
              checked={flags.sceneKit}
              onChange={(e) => toggle('sceneKit', e.target.checked)}
            />
            {dt('index.kitToggle')}
          </label>
        </li>
        <li>
          <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{dt('index.desert')}</h2>
          <p style={{ margin: 0 }}>{dt('index.desertHow')}</p>
          <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
            <input
              type="checkbox"
              data-testid="dev-desert-flag"
              checked={flags.pustynia}
              onChange={(e) => toggle('pustynia', e.target.checked)}
            />
            {dt('index.desertToggle')}
          </label>
          <p style={{ margin: '6px 0 0', display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>
            {(
              [
                ['compare=1', 'index.desertCompare'],
                ['quality=cinema', 'index.desertCinema'],
                ['quality=high', 'index.desertLight'],
              ] as const
            ).map(([q, key]) => (
              <Link
                key={q}
                to={`/dev/world?exp=pustynia-30&t=1025&${q}`}
                style={{ color: '#7fe7ff' }}
                data-testid={`dev-link-${q}`}
              >
                {dt(key)}
              </Link>
            ))}
          </p>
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
