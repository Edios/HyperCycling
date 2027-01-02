import { bikeOf } from '../../domain/bike';
import { resolveResistanceMode } from '../../domain/settings';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_PLAN_SETTINGS, type Plan, type PlanProgress } from '../../domain/plan';
import {
  FTP_TESTS,
  ftpTestKindOf,
  testAveragesFromRide,
  type FtpTestKind,
} from '../../domain/ftp-test';
import type { Player } from '../../domain/player';
import { finisherSec, hasFinisher } from '../../domain/finisher';
import { isCadenceCoach, rhythmOfRide } from '../../domain/cadence-coach';
import { flattenWorkout } from '../../domain/segments';
import { experienceText } from '../../domain/experience';
import { builtinPlans, getExperience } from '../data/builtin';
import { localizedText } from '../data/localized';
import { getRepositories } from '../data/repositories';
import { useSettings } from '../data/useSettings';
import { useLang, useT, type MessageKey } from '../i18n';
import { formatClock } from '../training/format';
import { saveSongOrder, useSoundtrackSession } from '../soundtrack/session';
import { useLastResult, type LastResult } from '../training/last-result';
import {
  againRuntime,
  clearRideNow,
  requestAutostart,
  requestRideNow,
} from '../training/ride-again';
import { RideSplit } from '../ui/RideSplit';
import { useDeviceStore, useDevicesState } from '../devices/useDevices';
import type { SetupState } from '../setup/model';
import { primeSound } from '../training/sound';
import { backTarget, originStore, readOrigin } from '../training/ride-origin';
import { useSessionStore } from '../training/session-store';
import { NoticePage } from '../screens/NoticePage';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Field } from '../ui/Field';
import { ProfileChart } from '../ui/ProfileChart';
import { Toggle } from '../ui/Toggle';
import {
  countTarget,
  ftpFormulaParts,
  ftpOutOfRange,
  MIN_COUNT_SEC,
  proposeFtp,
  reachedChapters,
  setupPath,
  testRiderOf,
  withFtp,
} from './model';
import { BackupReminder } from './BackupReminder';
import { FeltEffortCard } from './FeltEffort';
import { saveSessionLog, syncPlanEntry } from './persist';
import { survivesClosing, unsavedRides } from './unsaved-rides';
import { RideCard } from './RideCard';
import { RhythmCard } from './RhythmCard';
import styles from './SummaryScreen.module.css';

/** Route /summary. Redirects home when there is no finished session to show. */
export function SummaryScreen() {
  const result = useLastResult((s) => s.result);
  if (!result) {
    return <NoticePage titleKey="notice.noResultTitle" bodyKey="notice.noResultBody" />;
  }
  return <Summary result={result} />;
}

function fresh(planId: string): PlanProgress {
  return {
    id: planId,
    planId,
    startedAt: new Date().toISOString(),
    settings: DEFAULT_PLAN_SETTINGS,
    entries: [],
  };
}

function Summary({ result }: { result: LastResult }) {
  const t = useT();
  const [lang] = useLang();
  const navigate = useNavigate();
  const { settings, loaded } = useSettings();

  const segments = useMemo(
    () => flattenWorkout(result.workout, settings.effortTable, resolveResistanceMode(settings)),
    [result.workout, settings],
  );
  const totalSec = segments.reduce((s, x) => s + x.durationSec, 0);
  // A cadence-coach ride is judged by rhythm: scored from the recorded cadence, never without it.
  const coach = isCadenceCoach(result.workout);
  const rhythm = useMemo(
    () => (coach && result.ride ? rhythmOfRide(result.ride, segments) : null),
    [coach, result.ride, segments],
  );

  // The plan the ride can count toward: the one it was started from, else the active plan.
  const planId = result.plan?.planId ?? settings.activePlanId;
  const plan: Plan | undefined = useMemo(
    () => (planId === undefined ? undefined : builtinPlans.find((p) => p.id === planId)),
    [planId],
  );
  const [progress, setProgress] = useState<PlanProgress | undefined>();
  // "Try again" after a failed save: runs the writes below once more.
  const [attempt, setAttempt] = useState(0);
  const [planFailed, setPlanFailed] = useState(false);
  const progressLoaded = progress !== undefined;
  const fromPlan =
    result.plan !== undefined && result.restored !== true && result.riddenSec >= MIN_COUNT_SEC;
  useEffect(() => {
    if (!plan || progressLoaded) return undefined;
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const p = await repos.planProgress.get(plan.id);
        if (!live) return;
        setProgress(p ?? fresh(plan.id));
        setPlanFailed(false); // writing the entry, if there is one, has its own say below
      } catch (err) {
        console.warn('Loading plan progress failed', err);
        if (live && fromPlan) setPlanFailed(true);
      }
    })();
    return () => {
      live = false;
    };
  }, [plan, progressLoaded, fromPlan, attempt]);

  const target = useMemo(
    () =>
      loaded
        ? // A plan session is the workout itself: a Tabata added to it does not raise the bar.
          countTarget(result, plan, progress, totalSec - finisherSec(segments))
        : undefined,
    [loaded, result, plan, progress, totalSec, segments],
  );
  const [override, setOverride] = useState<boolean | undefined>();
  const counted = target !== undefined && (override ?? target.defaultOn);

  // Everything is saved as soon as the screen opens (a closed tab loses nothing); the toggle
  // adds or removes the plan entry, and the buttons only navigate. Both calls are idempotent.
  // A result restored after a reload was logged and counted the first time: show it, write nothing,
  // unless saving the ride failed then.
  const restored = result.restored === true;
  const [unsavedBefore] = useState(() => unsavedRides().some((r) => r.log.id === result.logId));
  const [saveState, setSaveState] = useState<'ok' | 'failed' | 'recovered'>('ok');
  const [retrying, setRetrying] = useState(false);
  const saveRide = useCallback(
    () => (restored && !unsavedBefore ? Promise.resolve(true) : saveSessionLog(result)),
    [result, restored, unsavedBefore],
  );
  useEffect(() => {
    let live = true;
    void saveRide().then((ok) => {
      if (!live) return;
      setRetrying(false);
      setSaveState((was) => (ok ? (was === 'ok' ? 'ok' : 'recovered') : 'failed'));
    });
    return () => {
      live = false;
    };
  }, [saveRide, attempt]);
  useEffect(() => {
    if (!target || restored) return undefined;
    let live = true;
    void syncPlanEntry(result, target, counted).then((ok) => {
      if (live) setPlanFailed(!ok);
    });
    return () => {
      live = false;
    };
  }, [result, target, counted, restored, attempt]);
  // The answer about the effort goes with the ride: a tap also tries a failed save again.
  const saveRideAgain = useCallback(async (): Promise<boolean> => {
    const ok = await saveRide();
    if (ok) setSaveState((was) => (was === 'failed' ? 'recovered' : was));
    return ok;
  }, [saveRide]);
  const retrySave = (): void => {
    setRetrying(true);
    setAttempt((n) => n + 1);
  };
  const tooShort = result.riddenSec < MIN_COUNT_SEC && result.plan !== undefined;

  // The result is cleared only once this screen has unmounted: clearing it while the route is
  // still /summary would trigger the "no result" redirect to / and override our own navigation.
  const clearOnUnmount = useRef(false);
  useEffect(
    () => () => {
      if (clearOnUnmount.current) useLastResult.getState().clear();
    },
    [],
  );
  const leave = (
    to: string,
    clear: boolean,
    state?: { cancelTo: string } & Pick<SetupState, 'tabata'>,
  ): void => {
    clearOnUnmount.current = clear;
    navigate(to, { state });
  };

  // Where the ride ended on the workout's axis (skipping moves it, unlike the time ridden).
  const reachedSec = result.reachedSec ?? result.riddenSec;
  const experience = result.experienceId ? getExperience(result.experienceId) : undefined;
  const chapters = useMemo(
    () => (experience ? reachedChapters(experience, result.workout, reachedSec) : undefined),
    [experience, result.workout, reachedSec],
  );
  const name = experience
    ? experienceText(experience, lang).title
    : localizedText(result.workout, lang).name;
  // "Done" goes back to the tab the ride was started from (else the ride's own kind).
  const back = useMemo(
    () =>
      backTarget(readOrigin(originStore()), {
        experience: experience !== undefined,
        plan: result.plan !== undefined,
      }),
    [experience, result.plan],
  );
  const done = (): void => leave(back.to, true);
  // "Ride again": the same workout and settings, straight into the countdown. Without the kept ride
  // (after a reload), on another bike or with the trainer gone it goes the way of "Ride": the setup
  // starts it with the last settings, or asks for what is missing.
  const trainerConnected = useDevicesState(useDeviceStore()).trainer.status === 'connected';
  const rideAgain = (): void => {
    primeSound();
    const rt = restored ? undefined : againRuntime(result.workout.id);
    const bike = trainerConnected ? 'smart' : bikeOf(settings);
    const sameBike =
      rt?.options?.bike === undefined ||
      (rt.options.bike === bike && (bike !== 'smart' || trainerConnected));
    // Cancel in the countdown goes where "Done" would: this screen's result is used up.
    if (!rt || !sameBike) {
      requestRideNow(result.workout.id);
      // The Tabata is for one ride and never remembered, so the setup has to be told.
      leave(setupPath(result), true, {
        cancelTo: back.to,
        ...(hasFinisher(result.workout) ? { tabata: true } : {}),
      });
      return;
    }
    useSessionStore.getState().load(rt);
    requestAutostart();
    leave('/train', true, { cancelTo: back.to });
  };
  const rideSettings = (): void => {
    clearRideNow();
    leave(setupPath(result), false);
  };
  // Escape is "Done": the ride is already saved, or kept to be saved later. Not while typing or with a dialog open.
  const doneRef = useRef(done);
  useLayoutEffect(() => {
    doneRef.current = done;
  });
  // Bound before the screen paints, so an Escape pressed as it shows is not lost.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      doneRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const testKind = ftpTestKindOf(result.workout.id);
  // The averages of the test blocks, when the recording covers them (undefined: typed by hand).
  const measured = useMemo(
    () =>
      testKind && result.ride
        ? testAveragesFromRide(testKind, segments, result.ride.samples)
        : undefined,
    [testKind, result.ride, segments],
  );
  // A connected trainer measured the test even when the equipment has no "shows watts" switch on.
  const showFtp =
    testKind !== undefined &&
    (settings.equipment.showsWatts || measured !== undefined) &&
    !restored;

  return (
    <main data-testid="summary-screen" className={styles.page}>
      <div className={styles.inner}>
        <h1 className={styles.heading}>
          <span data-testid="summary-name">{name}</span>
          {' · '}
          <span data-testid="summary-status">
            {result.completed ? t('summary.completed') : t('summary.ended')}
          </span>
        </h1>
        <p className={styles.time} data-testid="summary-ridden">
          {formatClock(result.riddenSec, { round: 'floor' })}
        </p>
        <p className={styles.timeLabel} data-testid="summary-ridden-label">
          {t('summary.ridden')}
        </p>
        {(saveState === 'failed' || planFailed) && (
          <Card className={styles.backup} data-testid="summary-unsaved">
            <div role="alert">
              <p className={styles.backupTitle}>
                {t(saveState === 'failed' ? 'summary.save.failed' : 'summary.save.planFailed')}
              </p>
              {saveState === 'failed' && (
                <p className={styles.detail}>
                  {t(
                    result.logId !== undefined && survivesClosing(result.logId)
                      ? 'summary.save.kept'
                      : 'summary.save.keepOpen',
                  )}
                </p>
              )}
            </div>
            <div className={styles.backupActions}>
              <Button onClick={retrySave} disabled={retrying}>
                {t('summary.save.retry')}
              </Button>
            </div>
          </Card>
        )}
        {saveState === 'recovered' && !planFailed && (
          <p className={styles.timeLabel} role="status">
            {t('summary.save.done')}
          </p>
        )}
        <div className={styles.chart}>
          <ProfileChart segments={segments} height="5.625rem" pastSec={reachedSec} thick />
        </div>
        {result.execution && (
          <p className={styles.timeLabel} data-testid="summary-execution">
            {t('summary.execution')}:{' '}
            {t('summary.executionDetail', {
              score: result.execution.total,
              met: result.execution.blocks.filter((b) => b.met).length,
              total: result.execution.blocks.length,
            })}
          </p>
        )}
        {/* A ride kept by an older version without an id cannot be found in the history. */}
        {(!restored || result.logId !== undefined) && (
          <FeltEffortCard result={result} saveRide={saveRideAgain} />
        )}
        {coach && <RhythmCard rhythm={rhythm} />}
        {result.ride && <RideCard ride={result.ride} saved={saveState !== 'failed'} />}
        {result.players.length > 0 && (
          <div className={styles.chips} data-testid="summary-players">
            {result.players.map((p) => (
              <Chip key={p.id} disabled>
                {p.name}
              </Chip>
            ))}
          </div>
        )}

        {experience && chapters && (
          <Card className={styles.count} data-testid="summary-experience">
            <p className={styles.detail}>
              {t('summary.experienceChapters', {
                reached: chapters.looks.length,
                total: chapters.total,
              })}
            </p>
            <ol className={styles.chapters}>
              {chapters.looks.map((look) => (
                <li key={look}>{t(`experience.looks.${look}` as MessageKey)}</li>
              ))}
            </ol>
          </Card>
        )}

        {tooShort && (
          <Card className={styles.count}>
            <p className={styles.detail} data-testid="count-short">
              {t('summary.countTooShort')}
            </p>
          </Card>
        )}

        {target && !restored && (
          <Card className={styles.count}>
            <Toggle label={t('summary.countTitle')} checked={counted} onChange={setOverride} />
            <p className={styles.detail} data-testid="count-detail">
              {t('summary.countDetail', {
                plan: localizedText(target.plan, lang).name,
                week: target.week,
                slot: t(target.slot === 'progres' ? 'tag.progres' : 'tag.freestyle'),
              })}
            </p>
          </Card>
        )}

        {showFtp && testKind && (
          <FtpCard
            key={testKind}
            kind={testKind}
            result={result}
            {...(measured ? { measured } : {})}
          />
        )}

        {/* Only a ride with its music on: an order nobody heard is not offered for saving. */}
        {result.config.music && <SongOrderCard workoutId={result.workout.id} />}

        <div className={styles.buttons}>
          <RideSplit
            variant="default"
            testId="summary-again"
            label={t('summary.again')}
            onRide={rideAgain}
            settings={{ onClick: rideSettings, testId: 'summary-ride-settings' }}
          />
          <Button variant="primary" onClick={done} data-testid="summary-back">
            {t('summary.done', { where: t(`summary.backTab.${back.tab}`) })}
          </Button>
        </div>

        <BackupReminder saved={saveRide} />
      </div>
    </main>
  );
}

/**
 * After a ride on a new song order (drawn in the ride setup): "Save the song order" makes it the
 * workout's saved music, the order the next ride plays again. Nothing shows after a ride on the
 * saved order. The card stays after saving, to say it was saved.
 */
function SongOrderCard({ workoutId }: { workoutId: string }) {
  const t = useT();
  const drawn = useSoundtrackSession((s) => s.drawn[workoutId] === true);
  const [status, setStatus] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');
  if (!drawn && status !== 'saved') return null;
  const save = async (): Promise<void> => {
    setStatus('busy');
    setStatus((await saveSongOrder(workoutId)) ? 'saved' : 'failed');
  };
  return (
    <Card className={styles.count} data-testid="summary-song-order">
      <p className={styles.detail}>{t('summary.songOrder.body')}</p>
      {status === 'saved' ? (
        <p className={styles.detail} role="status">
          {t('summary.songOrder.saved')}
        </p>
      ) : (
        <>
          <Button onClick={() => void save()} disabled={status === 'busy'}>
            {t('summary.songOrder.save')}
          </Button>
          {status === 'failed' && (
            <p role="alert" className={styles.error}>
              {t('summary.songOrder.failed')}
            </p>
          )}
        </>
      )}
    </Card>
  );
}

const FTP_INPUT_KEY: Record<FtpTestKind, MessageKey> = {
  ramp: 'settings.equipment.ramp.input',
  twenty: 'settings.equipment.twenty.input',
  twoByEight: 'settings.equipment.twoByEight.input',
};

const FTP_MEASURE_KEY: Record<FtpTestKind, MessageKey> = {
  ramp: 'settings.equipment.ramp.measure',
  twenty: 'settings.equipment.twenty.measure',
  twoByEight: 'settings.equipment.twoByEight.measure',
};

/**
 * After an FTP test: the measured power gives a proposed FTP (shared formula) for the rider.
 * `measured`: the averages from the recording, filled in for the rider to check or change.
 */
function FtpCard({
  kind,
  result,
  measured,
}: {
  kind: FtpTestKind;
  result: LastResult;
  measured?: readonly number[];
}) {
  const t = useT();
  const [players, setPlayers] = useState<Player[]>([]);
  const [entries, setEntries] = useState<string[]>(() =>
    Array.from({ length: FTP_TESTS[kind].inputs }, (_, i) => String(measured?.[i] ?? '')),
  );
  const [riderId, setRiderId] = useState('');
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | undefined>();

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const list = await repos.players.list();
        if (live) setPlayers(list);
      } catch (err) {
        console.warn('Loading players failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  const rider = players.find((p) => p.id === riderId) ?? testRiderOf(result, players);
  // Said, and open to change, whenever it is not simply "me" who rode alone.
  const showRider = players.length > 0 && (!rider?.isMe || result.players.length > 1);
  const proposal = proposeFtp(kind, entries);
  const formula = ftpFormulaParts(kind, entries);
  const inputKey = FTP_INPUT_KEY[kind];
  const measureKey = FTP_MEASURE_KEY[kind];

  const save = async (): Promise<void> => {
    if (!rider) {
      setMessage({ kind: 'error', text: t('summary.ftpChoose') });
      return;
    }
    if (proposal === undefined) {
      setMessage({ kind: 'error', text: t('summary.ftpBestError') });
      return;
    }
    const updated = withFtp(rider, proposal);
    if (!updated) {
      setMessage({ kind: 'error', text: t('summary.ftpOutOfRange', { ftp: proposal }) });
      return;
    }
    try {
      const repos = await getRepositories();
      await repos.players.put(updated);
      setPlayers((cur) => cur.map((p) => (p.id === updated.id ? updated : p)));
      setMessage({ kind: 'ok', text: t('summary.ftpSaved') });
    } catch (err) {
      console.warn('Saving the FTP failed', err);
      setMessage({ kind: 'error', text: t('summary.ftpSaveFailed') });
    }
  };

  return (
    <Card className={styles.ftp} data-testid="ftp-card">
      <h2>{t('summary.ftpTitle')}</h2>
      {measured && (
        <p className={styles.detail} data-testid="ftp-from-ride">
          {t('summary.ftpFromRide')}
        </p>
      )}
      {entries.map((value, i) => (
        <Field key={i} label={t(inputKey, { n: i + 1 })} hint={t(measureKey)}>
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              value={value}
              onChange={(e) => {
                setEntries((cur) => cur.map((old, k) => (k === i ? e.target.value : old)));
                setMessage(undefined);
              }}
            />
          )}
        </Field>
      ))}
      {formula && (
        <p className={styles.proposal} data-testid="ftp-proposal">
          {t('summary.ftpFormula', {
            expr: formula.expr,
            factor: formula.factor,
            ftp: formula.ftp,
          })}
        </p>
      )}
      {formula && ftpOutOfRange(formula.ftp) && (
        <p role="alert" className={styles.error} data-testid="ftp-range-warning">
          {t('summary.ftpOutOfRange', { ftp: formula.ftp })}
        </p>
      )}
      {showRider && (
        <Field label={t('summary.ftpWho')}>
          {(id) => (
            <select id={id} value={rider?.id ?? ''} onChange={(e) => setRiderId(e.target.value)}>
              {!rider && <option value="" />}
              {players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`${styles.message} ${message.kind === 'error' ? styles.error : ''}`}
        >
          {message.text}
        </p>
      )}
      <Button onClick={() => void save()}>{t('summary.ftpSave')}</Button>
    </Card>
  );
}
