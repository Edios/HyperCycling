import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import type { ClipPolicy } from './clip-policy';
import styles from './MotionSwitch.module.css';

/** Moving pictures on or off (WCAG 2.2.2). Not shown where the system already asks for no motion. */
export function MotionSwitch({ policy }: { policy: ClipPolicy }) {
  const t = useT();
  if (policy.fixed) return null;
  return (
    <button
      type="button"
      className={styles.pill}
      aria-pressed={policy.motion}
      onClick={policy.toggle}
      data-testid="experience-motion"
    >
      <Icon name={policy.motion ? 'pause' : 'play'} size={18} />
      {t('experience.motion')}
    </button>
  );
}
