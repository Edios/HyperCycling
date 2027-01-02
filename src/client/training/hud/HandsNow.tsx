import type { Hands } from '../../../domain/workout';
import { useT } from '../../i18n';
import type { HandsView } from '../view';
import styles from './HandsNow.module.css';

/** Where the two hands hold the bar: the middle, the sides, the far ends. */
const PLACES: Record<Hands, [left: [number, number], right: [number, number]]> = {
  1: [
    [17, 39],
    [31, 39],
  ],
  2: [
    [8, 33],
    [40, 33],
  ],
  3: [
    [7, 9],
    [41, 9],
  ],
};

/** The number, drawn as a part of the icon. */
const DIGIT: Record<Hands, string> = {
  1: 'M20 18l5-4v15',
  2: 'M19 18.5q0-5 5-5t5 4.6q0 3.4-9.5 10.9h10',
  3: 'M19.5 14h9l-5 6q5.5 0 5.5 4.4 0 4.8-5 4.8-3.8 0-5-2.7',
};

/** The handlebar from above, its ends pointing away from the rider, the hands on it and the number. */
export function HandsIcon({ hands }: { hands: Hands }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={styles.icon}
      data-hands={hands}
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.bar} d="M7 9v20q0 10 10 10h14q10 0 10-10V9" />
      {PLACES[hands].map(([cx, cy]) => (
        <circle key={cx} cx={cx} cy={cy} r="6.5" />
      ))}
      <path className={styles.digit} d={DIGIT[hands]} />
    </svg>
  );
}

/** Where the hands go now; highlighted in the last seconds before a change and just after it. */
export function HandsNow({ hands, reducedMotion }: { hands: HandsView; reducedMotion: boolean }) {
  const t = useT();
  const shown = hands.upcoming ?? hands.now;
  const isNew = hands.upcoming !== undefined || hands.changed;
  return (
    <span
      className={styles.hands}
      data-testid="hands-now"
      data-hands={shown}
      data-new={isNew || undefined}
      data-animated={(isNew && !reducedMotion) || undefined}
      role="img"
      aria-label={t(`training.hands.place${shown}`)}
    >
      <HandsIcon hands={shown} />
    </span>
  );
}
