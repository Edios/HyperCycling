import type { Ref } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from './Icon';
import styles from './RideSplit.module.css';

interface Props {
  /** The Ride part: its text, what it does and its test id. */
  label: string;
  onRide: () => void;
  testId?: string;
  /** Accessible name of Ride when the text alone does not say which ride. */
  rideLabel?: string;
  /** The gear: a link to the ride's settings, or an action when the screen has to do more. */
  settings: { to?: string; onClick?: () => void; testId: string };
  /** `default`: the quiet frame, for a screen with another primary action. */
  variant?: 'primary' | 'default';
  disabled?: boolean;
  className?: string | undefined;
  ref?: Ref<HTMLButtonElement>;
}

/** "Ride" (three quarters) and, past a separator, a gear to the ride's settings, in one shape. */
export function RideSplit({
  label,
  onRide,
  testId,
  rideLabel,
  settings,
  variant = 'primary',
  disabled = false,
  className,
  ref,
}: Props) {
  const t = useT();
  const name = t('home.rideSettings');
  const gear = {
    className: styles.gear,
    'aria-label': name,
    title: name,
    'data-testid': settings.testId,
  };
  const cls = [styles.split, variant === 'primary' ? styles.pri : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={cls} data-disabled={disabled || undefined}>
      <button
        ref={ref}
        type="button"
        className={styles.go}
        onClick={onRide}
        disabled={disabled}
        aria-label={rideLabel}
        data-testid={testId}
      >
        <Icon name="play" size={22} />
        {label}
      </button>
      <span className={styles.sep} aria-hidden="true" />
      {settings.to !== undefined && !disabled ? (
        <Link to={settings.to} onClick={settings.onClick} {...gear}>
          <Icon name="settings" size={26} />
        </Link>
      ) : (
        <button type="button" onClick={settings.onClick} disabled={disabled} {...gear}>
          <Icon name="settings" size={26} />
        </button>
      )}
    </div>
  );
}
