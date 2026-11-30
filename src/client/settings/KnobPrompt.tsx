import { useState } from 'react';
import { bikeForWattsAnswer, bikeSettings } from '../../domain/bike';
import { useSettings, updateSettings } from '../data/useSettings';
import { useSessionStore } from '../training/session-store';
import { useT } from '../i18n';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/**
 * One-time question for profiles saved before stepped effort existed: those keep smooth ramps
 * until the rider says they use a manual knob. Fresh profiles already default to the knob.
 */
export function KnobPrompt() {
  const t = useT();
  const { settings, loaded } = useSettings();
  const [dismissed, setDismissed] = useState(false);
  const sessionOpen = useSessionStore((s) => s.runtime !== undefined);
  if (!loaded || dismissed || sessionOpen || settings.resistanceMode !== undefined) return null;
  // Stored as a whole bike (never the mode alone), so a knob with watts is knob + power meter.
  const answer = (knob: boolean): void => {
    const eq = settings.equipment;
    const kind = knob ? bikeForWattsAnswer('knob', eq.showsWatts) : 'smart';
    void updateSettings(bikeSettings(kind, eq, eq.showsCadence)).catch(() => setDismissed(true));
  };
  return (
    <Modal title={t('knobPrompt.title')} onClose={() => setDismissed(true)}>
      <p>{t('knobPrompt.body')}</p>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Button variant="primary" onClick={() => answer(true)}>
          {t('knobPrompt.yes')}
        </Button>
        <Button onClick={() => answer(false)}>{t('knobPrompt.no')}</Button>
      </div>
    </Modal>
  );
}
