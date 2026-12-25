import { useEffect, useRef, useState } from 'react';
import { getRepositories } from '../data/repositories';
import {
  checkImportFile,
  importFromFile,
  triggerDownload,
  type DownloadFn,
  type ImportResult,
} from '../data/import-export';
import { exportNow, isStoragePersistent, lastExportAt, restartReminder } from '../data/keep-data';
import { editMemories } from '../setup/ride-memory';
import { useSettings } from '../data/useSettings';
import { useLang, useT, type MessageKey } from '../i18n';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Toast } from '../ui/Toast';
import { ClearAllData } from './ClearAllData';
import { useSave } from './save';
import styles from './Settings.module.css';

type Location = { kind: 'server'; path: string } | { kind: 'browser' } | { kind: 'unknown' };

/** Where the data is stored: the database file on the local server, or the browser on Pages. */
function useLocation(): Location | undefined {
  const browser = import.meta.env.VITE_STORAGE === 'indexeddb';
  const [where, setWhere] = useState<Location | undefined>();
  useEffect(() => {
    if (browser) return undefined;
    let cancelled = false;
    fetch('/api/location')
      .then((r) => r.json() as Promise<{ dbPath?: unknown }>)
      .then((body) => (typeof body.dbPath === 'string' ? body.dbPath : undefined))
      .catch(() => undefined)
      .then((path) => {
        if (!cancelled) setWhere(path ? { kind: 'server', path } : { kind: 'unknown' });
      });
    return () => {
      cancelled = true;
    };
  }, [browser]);
  return browser ? { kind: 'browser' } : where;
}

/** Whether the browser promised to keep the data; undefined while unknown. */
function useLastingStorage(): boolean | undefined {
  const [lasting, setLasting] = useState<boolean | undefined>();
  useEffect(() => {
    let live = true;
    void isStoragePersistent().then((v) => {
      if (live) setLasting(v);
    });
    return () => {
      live = false;
    };
  }, []);
  return lasting;
}

const REASON_KEY: Record<Extract<ImportResult, { ok: false }>['reason'], MessageKey> = {
  notJson: 'settings.data.reason.notJson',
  wrongApp: 'settings.data.reason.wrongApp',
  unsupportedVersion: 'settings.data.reason.unsupportedVersion',
  invalid: 'settings.data.reason.invalid',
  failed: 'settings.data.reason.failed',
};

interface DataSectionProps {
  /** Test seams. */
  download?: DownloadFn;
  reload?: () => void;
}

export function DataSection({
  download = triggerDownload,
  reload = () => window.location.reload(),
}: DataSectionProps) {
  const t = useT();
  const save = useSave();
  const { settings } = useSettings();
  const where = useLocation();
  const picker = useRef<HTMLInputElement>(null);
  const [exportError, setExportError] = useState(false);
  const [pending, setPending] = useState<File | undefined>();
  const [result, setResult] = useState<ImportResult | undefined>();
  const [cleared, setCleared] = useState(false);
  const [exported, setExported] = useState(false);
  const [lang] = useLang();
  const [lastExport, setLastExport] = useState(lastExportAt);
  const lasting = useLastingStorage();

  useEffect(() => {
    if (!result?.ok) return undefined;
    const id = setTimeout(reload, 1500);
    return () => clearTimeout(id);
  }, [result, reload]);

  const doExport = async (): Promise<void> => {
    setExportError(false);
    try {
      await exportNow(download);
      setLastExport(lastExportAt());
      setExported(true);
    } catch (err) {
      console.warn('Export failed', err);
      setExportError(true);
    }
  };

  const doImport = async (file: File): Promise<void> => {
    setPending(undefined);
    try {
      const imported = await importFromFile(await getRepositories(), file);
      // The data has a copy: the file it came from.
      if (imported.ok) restartReminder();
      setResult(imported);
    } catch (err) {
      setResult({
        ok: false,
        reason: 'failed',
        details: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const clearYoutube = async (): Promise<void> => {
    // The link that Setup prefills lives in the last session; forget it together with the list.
    const last = settings.lastSession;
    const rest = last ? { ...last } : undefined;
    if (rest) delete rest.youtubeUrl;
    const ok = await save({
      recentYoutubeUrls: [],
      ...(last?.youtubeUrl !== undefined && rest ? { lastSession: rest } : {}),
      ...(settings.rideMemory
        ? { rideMemory: editMemories(settings.rideMemory, (r) => delete r.youtubeUrl) }
        : {}),
    });
    setCleared(ok);
  };

  return (
    <div className={styles.stack}>
      <div className={styles.dataBlock}>
        <h3 className={styles.subTitle}>{t('settings.data.exportTitle')}</h3>
        <p className={styles.note}>{t('settings.data.exportBody')}</p>
        {lastExport !== undefined && (
          <p className={styles.note} data-testid="last-export">
            {t('settings.data.lastExport', {
              date: new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format(
                new Date(lastExport),
              ),
            })}
          </p>
        )}
        <div>
          <Button onClick={() => void doExport()}>{t('settings.data.exportButton')}</Button>
        </div>
        {exportError && (
          <p role="alert" className={styles.error}>
            {t('settings.data.exportFailed')}
          </p>
        )}
      </div>

      <div className={styles.dataBlock}>
        <h3 className={styles.subTitle}>{t('settings.data.importTitle')}</h3>
        <p className={styles.note}>{t('settings.data.importBody')}</p>
        <div>
          <input
            ref={picker}
            type="file"
            accept="application/json,.json"
            className={styles.srOnly}
            data-testid="import-file"
            aria-label={t('settings.data.importButton')}
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                setResult(undefined);
                // Check first: an unusable file never reaches the "replace everything?" question.
                void checkImportFile(file).then((checked) => {
                  if (checked.ok) setPending(file);
                  else setResult(checked);
                });
              }
            }}
          />
          <Button onClick={() => picker.current?.click()}>{t('settings.data.importButton')}</Button>
        </div>
        {result &&
          (result.ok ? (
            <p role="status" className={styles.note} data-testid="import-result">
              {t('settings.data.importOk')}
            </p>
          ) : (
            <div role="alert" className={styles.error} data-testid="import-result">
              <p>
                {t('settings.data.importFailed')} {t(REASON_KEY[result.reason])}
              </p>
              {result.details && (
                <details data-testid="import-details">
                  <summary>{t('settings.data.details')}</summary>
                  <code>{result.details}</code>
                </details>
              )}
            </div>
          ))}
      </div>

      <div className={styles.dataBlock}>
        <h3 className={styles.subTitle}>{t('settings.data.locationTitle')}</h3>
        <p className={styles.note} data-testid="data-location">
          {where?.kind === 'server' && t('settings.data.locationServer', { path: where.path })}
          {where?.kind === 'browser' && t('settings.data.locationBrowser')}
          {where?.kind === 'unknown' && t('settings.data.locationUnknown')}
        </p>
        {where?.kind === 'browser' && lasting !== undefined && (
          <p className={styles.note} data-testid="data-lasting">
            {t(lasting ? 'settings.data.lastingYes' : 'settings.data.lastingNo')}
          </p>
        )}
      </div>

      <div className={styles.dataBlock}>
        <h3 className={styles.subTitle}>{t('settings.data.youtubeTitle')}</h3>
        <p className={styles.note}>
          {t('settings.data.youtubeCount', { n: settings.recentYoutubeUrls.length })}
        </p>
        <div>
          <Button
            disabled={settings.recentYoutubeUrls.length === 0}
            onClick={() => void clearYoutube()}
          >
            {t('settings.data.youtubeClear')}
          </Button>
        </div>
        <span role="status" className={styles.note}>
          {cleared && settings.recentYoutubeUrls.length === 0 && t('settings.data.youtubeCleared')}
        </span>
      </div>

      <ClearAllData
        onExport={doExport}
        exportFailed={exportError}
        serverBackup={where?.kind === 'server'}
        reload={reload}
      />

      {exported && (
        <Toast message={t('settings.data.exported')} onClose={() => setExported(false)} />
      )}

      {pending && (
        <Modal title={t('settings.data.importConfirmTitle')} onClose={() => setPending(undefined)}>
          <p>{t('settings.data.importConfirmBody', { file: pending.name })}</p>
          <div className={styles.dialogActions}>
            <Button data-autofocus onClick={() => setPending(undefined)}>
              {t('settings.data.cancel')}
            </Button>
            <Button variant="primary" onClick={() => void doImport(pending)}>
              {t('settings.data.importConfirmYes')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
