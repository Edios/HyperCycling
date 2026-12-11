import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { triggerDownload } from '../data/import-export';
import { useT, type MessageKey } from '../i18n';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';
import { Toast } from '../ui/Toast';
import {
  nextVerdict,
  resultOf,
  saveResults,
  tally,
  toMarkdown,
  useChecklist,
  withCheck,
  withNote,
} from './checklist';
import { prepareScenario } from './launch';
import { ALL_CHECKS, SCENARIOS, type CheckId, type Scenario, type ScenarioId } from './scenarios';
import { exitTestMode } from './test-mode';
import { setTestSpeed, useTestSpeed, type Speed } from './time-scale';
import styles from './TestMode.module.css';

const APP_VERSION = import.meta.env.VITE_APP_VERSION ?? 'dev';

const checkKey = (id: ScenarioId, c: CheckId): MessageKey =>
  c.startsWith('common.')
    ? (`testMode.${c}` as MessageKey)
    : (`testMode.scenario.${id}.${c}` as MessageKey);

type Notice = 'copied' | 'copyFailed' | 'saved';

/** Route /test (test mode only): one card per scenario with its checklist, and the export. */
export function ScenariosPage() {
  const t = useT();
  const navigate = useNavigate();
  const speed = useTestSpeed((s) => s.speed);
  const results = useChecklist((s) => s.results);
  const [busy, setBusy] = useState<ScenarioId | null>(null);
  const [failed, setFailed] = useState<ScenarioId | null>(null);
  const [notice, setNotice] = useState<{ kind: Notice; id: number } | null>(null);

  const start = async (s: Scenario): Promise<void> => {
    setBusy(s.id);
    setFailed(null);
    try {
      navigate(await prepareScenario(s));
    } catch (err) {
      console.warn('Preparing the scenario failed', err);
      setFailed(s.id);
    } finally {
      setBusy(null);
    }
  };

  const markdown = (): string =>
    toMarkdown(results, {
      title: t('testMode.markdown.title'),
      meta: t('testMode.markdown.meta', {
        date: new Date().toISOString().slice(0, 16).replace('T', ' '),
        version: APP_VERSION,
        speed,
      }),
      scenarioTitle: (id) => t(`testMode.scenario.${id}.title` as MessageKey),
      check: (id, c) => t(checkKey(id, c)),
      noteLabel: t('testMode.markdown.note'),
      notChecked: t('testMode.markdown.notChecked'),
    });

  const say = (kind: Notice): void => setNotice({ kind, id: Date.now() });
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(markdown());
      say('copied');
    } catch {
      say('copyFailed');
    }
  };
  const download = (): void => {
    const blob = new Blob([markdown()], { type: 'text/markdown;charset=utf-8' });
    triggerDownload(blob, `hypercycling-test-${new Date().toISOString().slice(0, 10)}.md`);
    say('saved');
  };

  return (
    <main className={styles.page} data-testid="scenarios-page">
      <h1 className={styles.title}>{t('testMode.page.title')}</h1>
      <p className={styles.lead}>{t('testMode.page.lead')}</p>
      <div className={styles.toolbar}>
        <div className={styles.speed}>
          <Segmented<`${Speed}`>
            label={t('testMode.page.speed')}
            value={`${speed}`}
            options={[
              { value: '10', label: t('testMode.page.speedFast') },
              { value: '1', label: t('testMode.page.speedReal') },
            ]}
            onChange={(v) => setTestSpeed(v === '1' ? 1 : 10)}
          />
          <p className={styles.small}>{t('testMode.page.speedNote')}</p>
        </div>
      </div>
      <ul className={styles.list}>
        {SCENARIOS.map((s) => {
          const r = resultOf(results, s.id);
          const n = tally(r);
          return (
            <li key={s.id} className={styles.card} data-testid={`scenario-${s.id}`}>
              <div className={styles.cardHead}>
                <h2 className={styles.cardTitle}>
                  {t(`testMode.scenario.${s.id}.title` as MessageKey)}
                </h2>
                <span className={styles.chip}>{t(`testMode.page.screen.${s.screen}`)}</span>
              </div>
              <p className={styles.body}>{t(`testMode.scenario.${s.id}.body` as MessageKey)}</p>
              <Button
                variant="primary"
                data-testid={`scenario-start-${s.id}`}
                disabled={busy !== null}
                onClick={() => void start(s)}
              >
                {busy === s.id ? t('testMode.page.preparing') : t('testMode.page.start')}
              </Button>
              {failed === s.id && (
                <p role="alert" className={styles.error}>
                  {t('testMode.page.failed')}
                </p>
              )}
              <h3 className={styles.checksTitle}>{t('testMode.page.checksTitle')}</h3>
              <p className={styles.small}>
                {t('testMode.page.progress', { done: n.done, total: n.total, failed: n.failed })}
              </p>
              <ul className={styles.checks}>
                {ALL_CHECKS.map((c) => {
                  const v = r.checks[c];
                  const label = t(checkKey(s.id, c));
                  return (
                    <li key={c}>
                      <button
                        type="button"
                        className={styles.check}
                        data-verdict={v ?? 'none'}
                        data-testid={`check-${s.id}-${c}`}
                        aria-label={`${label}: ${t(`testMode.page.verdict.${v ?? 'none'}`)}`}
                        onClick={() =>
                          saveResults(withCheck(results, s.id, c, nextVerdict(v), new Date()))
                        }
                      >
                        <span className={styles.mark} aria-hidden="true">
                          {v === 'ok' ? '✓' : v === 'fail' ? '✗' : '–'}
                        </span>
                        <span>{label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <label className={styles.noteLabel}>
                {t('testMode.page.note')}
                <textarea
                  className={styles.note}
                  rows={2}
                  value={r.note}
                  placeholder={t('testMode.page.notePlaceholder')}
                  data-testid={`note-${s.id}`}
                  onChange={(e) => saveResults(withNote(results, s.id, e.target.value, new Date()))}
                />
              </label>
            </li>
          );
        })}
      </ul>
      <section className={styles.export} aria-labelledby="test-export-title">
        <h2 id="test-export-title" className={styles.cardTitle}>
          {t('testMode.page.exportTitle')}
        </h2>
        <p className={styles.small}>{t('testMode.page.checkHint')}</p>
        <div className={styles.actions}>
          <Button variant="primary" data-testid="test-export-download" onClick={download}>
            {t('testMode.page.download')}
          </Button>
          <Button data-testid="test-export-copy" onClick={() => void copy()}>
            {t('testMode.page.copy')}
          </Button>
          <Button variant="text" data-testid="test-results-reset" onClick={() => saveResults({})}>
            {t('testMode.page.reset')}
          </Button>
        </div>
      </section>
      <Button data-testid="test-mode-leave" onClick={() => exitTestMode()}>
        {t('testMode.page.exit')}
      </Button>
      {notice && (
        <Toast
          key={notice.id}
          message={t(`testMode.page.${notice.kind}`)}
          onClose={() => setNotice(null)}
        />
      )}
    </main>
  );
}
