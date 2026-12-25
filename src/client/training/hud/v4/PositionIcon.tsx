import type { Position } from '../../../../domain/workout';
import styles from './HudV4.module.css';

/**
 * The rider on a bike, seated or out of the saddle: the body is bold, the bike thin and dimmed, so
 * the posture reads first. Decorative: the word next to it or a label carries the meaning.
 */
export function PositionIcon({ position }: { position: Position }) {
  const standing = position === 'standing';
  return (
    <svg
      viewBox="0 0 48 48"
      className={styles.rider}
      data-position={position}
      aria-hidden="true"
      focusable="false"
    >
      <g className={styles.bike}>
        <path d="M5 45.5h38M22 37l15-1M34 30l5-12M37 18l6-1" />
        <circle cx="37" cy="36.5" r="7" />
        <path d={standing ? 'M10 29l11 8' : 'M12 25l9 12'} />
      </g>
      <path d={standing ? 'M3 28.5h12' : 'M6 24.5h12'} strokeWidth="3.4" />
      <circle cx={standing ? 36 : 33} cy={standing ? 5 : 6.5} r="4.6" className={styles.head} />
      <path d={standing ? 'M22 16L31 10l8 8' : 'M13 19L27 13l12 5'} strokeWidth="5.2" />
      <path d={standing ? 'M22 16l5 11-5 10.5' : 'M13 19l13.5 5.5L22 37'} strokeWidth="5.2" />
    </svg>
  );
}
