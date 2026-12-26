import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DEFAULT_PLAN_SETTINGS } from '../../domain/plan';
import { scaleForPlan } from '../../domain/scale';
import { flattenWorkout } from '../../domain/segments';
import { isActiveSessionFresh, rideIdOf, type ActiveSession } from '../../domain/session-log';
import { builtinWorkouts } from '../data/builtin';
import { localizedText } from '../data/localized';
import { getRepositories } from '../data/repositories';
import { resolveResistanceMode } from '../../domain/settings';
import { useSettings } from '../data/useSettings';
import { useLang, useT } from '../i18n';
import { formatClock } from '../training/format';
import { isSessionOf, unsavedRides } from '../summary/unsaved-rides';
import { useSessionStore, type SessionRuntime } from '../training/session-store';
import { Button } from '../ui/Button';
import { ProfileChart } from '../ui/ProfileChart';
import { useFocusTrap } from '../ui/useFocusTrap';
import { clearIfUnchanged, keepInterrupted } from './keep-interrupted';
import { buildRuntime, pickPlayers, snapshotFits, totalSec } from './model';
import styles from './ResumePrompt.module.css';

interface Pending {
  runtime: SessionRuntime;
  active: ActiveSession;
  minutesAgo: number;
}

async function clearActive(active: ActiveSession): Promise<void> {
  try {
    await clearIfUnchanged(active);
  } catch (err) {
    console.warn('Clearing the interrupted session failed', err);
  }
}

/**
 * Once per app start: offers to continue a session that was interrupted at most two hours ago.
 * A ride that is older, or cannot be resumed, goes to the history as unfinished: ridden time is
 * never deleted without asking.
 */
export function ResumePrompt() {
  const navigate = useNavigate();
  const { settings, loaded } = useSettings();
  const effortTable = useRef(settings.effortTable);
  const resistanceMode = useRef(resolveResistanceMode(settings));
  useEffect(() => {
    effortTable.current = settings.effortTable;
    resistanceMode.current = resolveResistanceMode(settings);
  });
  const [pending, setPending] = useState<Pending | undefined>();
  // Never replace a session that is already on screen.
  const sessionOpen = useSessionStore((s) => s.runtime !== undefined);

  // Once a session is on screen the offer is obsolete for good: drop it, so it cannot resurface
  // when that session is cleared again (e.g. Leave without saving).
  if (sessionOpen && pending) setPending(undefined);

  useEffect(() => {
    if (!loaded) return undefined;
    let live = true;
    // Finished rides still waiting to be saved, read before anything else can save them.
    const finished = unsavedRides();
    void (async () => {
      try {
        const repos = await getRepositories();
        const active = await repos.activeSession.get();
        if (!active || !live) return;
        // Not interrupted: it goes to the history, and this record with it, once saving works.
        if (finished.some((r) => isSessionOf(r, active))) return;
        const now = new Date();
        const stored =
          builtinWorkouts.find((w) => w.id === active.workoutId) ??
          (await repos.workouts.get(active.workoutId));
        // The session carries its own workout copy, so a deleted original must not discard it.
        const workout = active.workout ?? stored;
        if (!workout || !isActiveSessionFresh(active, now.toISOString())) {
          await keepInterrupted(active);
          return;
        }
        let ridden = active.workout ?? workout;
        if (!active.workout && stored && active.plan) {
          // Older records carry no workout: rebuild it from the plan's stored settings.
          const progress = await repos.planProgress.get(active.plan.planId);
          const ps = progress?.settings ?? DEFAULT_PLAN_SETTINGS;
          try {
            ridden = scaleForPlan(stored, ps);
          } catch (err) {
            console.warn('Rebuilding the interrupted workout failed', err);
            await keepInterrupted(active);
            return;
          }
        }
        const segments = flattenWorkout(ridden, effortTable.current, resistanceMode.current);
        if (!snapshotFits(segments, active.snapshot)) {
          await keepInterrupted(active);
          return;
        }
        const players = pickPlayers(await repos.players.list(), active.config.playerIds);
        const playerIds = players.map((p) => p.id);
        const config = {
          ...active.config,
          playerIds,
          ...(playerIds.length === 0 && active.config.hud === 'players'
            ? { hud: 'solo' as const }
            : {}),
        };
        if (!live || useSessionStore.getState().runtime) return;
        setPending({
          runtime: buildRuntime(ridden, segments, config, players, active.plan, active.options),
          active,
          minutesAgo: Math.max(
            0,
            Math.round((now.getTime() - Date.parse(active.savedAt)) / 60_000),
          ),
        });
      } catch (err) {
        console.warn('Checking for an interrupted session failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, [loaded]);

  if (!pending || sessionOpen) return null;

  const resume = (): void => {
    const { runtime, active } = pending;
    useSessionStore.getState().load({ ...runtime, rideId: rideIdOf(active) }, active.snapshot);
    setPending(undefined);
    navigate('/train');
  };
  const discard = (): void => {
    setPending(undefined);
    void clearActive(pending.active);
  };
  const save = async (): Promise<void> => {
    await keepInterrupted(pending.active);
    setPending(undefined);
  };
  return <ResumeDialog pending={pending} onResume={resume} onSave={save} onDiscard={discard} />;
}

function ResumeDialog({
  pending,
  onResume,
  onSave,
  onDiscard,
}: {
  pending: Pending;
  onResume: () => void;
  /** Rejects when the ride could not be saved. */
  onSave: () => Promise<void>;
  onDiscard: () => void;
}) {
  const t = useT();
  const [lang] = useLang();
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = (): void => {
    setSaving(true);
    setFailed(false);
    onSave().catch((err) => {
      console.warn('Saving the interrupted ride failed', err);
      setSaving(false);
      setFailed(true);
    });
  };
  const { runtime, active, minutesAgo } = pending;
  const total = totalSec(runtime.segments);
  const snap = active.snapshot;

  return (
    <div className={styles.backdrop}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="resume-title"
        data-testid="resume-prompt"
        className={styles.panel}
      >
        <h2 id="resume-title">{t('resume.title')}</h2>
        <p className={styles.mut}>
          {t('resume.body', {
            name: localizedText(runtime.workout, lang).name,
            minutes: minutesAgo,
          })}
        </p>
        <div className={styles.chart}>
          <ProfileChart
            segments={runtime.segments}
            height="5rem"
            thick
            pastSec={snap.workoutElapsedSec}
          />
        </div>
        <div className={`${styles.row} ${styles.mut}`}>
          <span data-testid="resume-progress">
            {t('resume.progress', {
              n: snap.segmentIndex + 1,
              total: runtime.segments.length,
              elapsed: formatClock(snap.workoutElapsedSec, { round: 'floor' }),
              duration: formatClock(total),
            })}
          </span>
          <span>{t('resume.paused')}</span>
        </div>
        <p className={styles.mut}>{t('resume.discardNote')}</p>
        {failed && <p role="alert">{t('resume.saveFailed')}</p>}
        <div className={styles.actions}>
          <Button onClick={onDiscard} disabled={saving}>
            {t('resume.discard')}
          </Button>
          <Button onClick={save} disabled={saving}>
            {t('resume.save')}
          </Button>
          <Button variant="primary" autoFocus onClick={onResume} disabled={saving}>
            {t('resume.resume')}
          </Button>
        </div>
      </div>
    </div>
  );
}
