import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useT } from '../i18n';
import { Toast } from '../ui/Toast';
import { storeUnsavedRides, survivesClosing, unsavedRides } from './unsaved-rides';

const NOTE_MS = 12_000;

/**
 * Rides that could not be saved are tried again when the app starts and after the summary or a
 * ride is left, and the rider is told how it went. The summary has its own message.
 */
export function UnsavedRides() {
  const t = useT();
  const { pathname } = useLocation();
  const busyScreen = pathname === '/summary' || pathname === '/train';
  const [outcome, setOutcome] = useState<'laterDone' | 'laterFailed' | 'keepOpen' | undefined>();

  const save = useCallback((): void => {
    if (unsavedRides().length === 0) return;
    void storeUnsavedRides().then(({ saved, failed }) => {
      const kept = unsavedRides().every((r) => survivesClosing(r.log.id));
      setOutcome(
        failed > 0 ? (kept ? 'laterFailed' : 'keepOpen') : saved > 0 ? 'laterDone' : undefined,
      );
    });
  }, []);
  useEffect(() => {
    if (!busyScreen) save();
  }, [busyScreen, save]);

  if (busyScreen || !outcome) return null;
  return (
    <Toast
      key={outcome}
      message={t(`summary.save.${outcome}`)}
      durationMs={NOTE_MS}
      onClose={() => setOutcome(undefined)}
      {...(outcome !== 'laterDone'
        ? { action: { label: t('summary.save.retry'), onClick: save } }
        : {})}
    />
  );
}
