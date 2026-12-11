import { useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import settingsStyles from '../settings/Settings.module.css';
import styles from './TestMode.module.css';
import { enterTestMode, exitTestMode, isTestMode } from './test-mode';

/** Settings → About → Test mode (T1): the per-device switch to the demo profile. */
export function TestModeSection() {
  const t = useT();
  const navigate = useNavigate();
  const on = isTestMode();
  return (
    <div className={styles.section} data-testid="test-mode-section">
      <p className={settingsStyles.note}>
        {t(on ? 'testMode.settings.active' : 'testMode.settings.lead')}
      </p>
      <div className={styles.actions}>
        {on ? (
          <>
            <Button variant="primary" onClick={() => navigate('/test')}>
              {t('testMode.settings.open')}
            </Button>
            <Button data-testid="test-mode-exit" onClick={() => exitTestMode()}>
              {t('testMode.settings.exit')}
            </Button>
          </>
        ) : (
          <Button data-testid="test-mode-enter" onClick={() => enterTestMode()}>
            {t('testMode.settings.enter')}
          </Button>
        )}
      </div>
    </div>
  );
}
