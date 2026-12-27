import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Player } from '../../domain/player';
import type { SessionLog } from '../../domain/session-log';
import { localizedText } from '../data/localized';
import { getRepositories } from '../data/repositories';
import { useLibrary } from '../data/useLibrary';
import { NewDot } from '../guide/NewDot';
import { useLang, useT } from '../i18n';
import { useMePlayer } from '../settings/useMePlayer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Icon } from '../ui/Icon';
import { formatDuration, monthSummary, recentRides } from './model';
import { MyData } from './MyData';
import { RideDetails } from './RideDetails';
import styles from './ProfileScreen.module.css';

const HISTORY_LIMIT = 10;

/** Other players and the ride logs, read once when the screen opens. */
function useProfileData() {
  const [data, setData] = useState<{ players: Player[]; logs: SessionLog[] }>({
    players: [],
    logs: [],
  });
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const repos = await getRepositories();
        const [players, logs] = await Promise.all([repos.players.list(), repos.sessionLogs.list()]);
        if (live) setData({ players, logs });
      } catch (err) {
        console.warn('Loading the profile failed', err);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const forget = (id: string): void =>
    setData((d) => ({ ...d, logs: d.logs.filter((l) => l.id !== id) }));
  return { ...data, forget };
}

/** Route /profile: who you are. FTP, weight and max heart rate, your rides and your group. */
export function ProfileScreen() {
  const t = useT();
  const mePlayer = useMePlayer();
  const { me } = mePlayer;
  const { players, logs, forget } = useProfileData();

  return (
    <div data-testid="profile-screen">
      <main className={styles.main}>
        <div className={styles.head}>
          <span className={styles.avatar} aria-hidden="true">
            {me ? me.name.slice(0, 1).toUpperCase() : <Icon name="profile" size={26} />}
          </span>
          <div>
            <h1 className={styles.title}>{me?.name ?? t('profile.title')}</h1>
            <p className={styles.lead}>{t('profile.lead')}</p>
          </div>
        </div>
        <div className={styles.split}>
          <div className={styles.col}>
            <MyData mePlayer={mePlayer} />
            <Places />
          </div>
          <div className={styles.col}>
            <Month logs={logs} />
            <History logs={logs} players={players} onDeleted={forget} />
            <People players={players} me={me} />
          </div>
        </div>
      </main>
    </div>
  );
}

/** Everything else that is about the rider or the app: one row each. */
const PLACES = [
  { id: 'devices', to: '/settings?section=devices', icon: 'trainer', testId: 'profile-devices' },
  { id: 'music', to: '/music', icon: 'music', testId: 'me-music' },
  { id: 'settings', to: '/settings', icon: 'settings', testId: 'nav-settings' },
  { id: 'help', to: '/how-it-works', icon: 'help', testId: 'nav-how-it-works' },
  { id: 'news', to: '/whats-new', icon: 'bolt', testId: 'me-whats-new' },
] as const;

function Places() {
  const t = useT();
  return (
    <nav className={styles.places} aria-label={t('profile.places')}>
      {PLACES.map((p) => (
        <Link key={p.id} to={p.to} className={styles.place} data-testid={p.testId}>
          <span className={styles.placeIcon} aria-hidden="true">
            <Icon name={p.icon} size={26} />
          </span>
          <span className={styles.placeText}>
            <b>{t(`profile.rows.${p.id}.title`)}</b>
            <span>{t(`profile.rows.${p.id}.body`)}</span>
          </span>
          {p.id === 'news' && <NewDot />}
          <span aria-hidden="true" className={styles.arrow}>
            ›
          </span>
        </Link>
      ))}
    </nav>
  );
}

interface HistoryProps {
  logs: readonly SessionLog[];
  players: readonly Player[];
  onDeleted: (id: string) => void;
}

function History({ logs, players, onDeleted }: HistoryProps) {
  const t = useT();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<SessionLog | undefined>();
  const [deleted, setDeleted] = useState(false);
  const title = useRef<HTMLSpanElement>(null);
  const [lang] = useLang();
  const { workouts } = useLibrary();
  const names = useMemo(
    () => new Map(workouts.map((w) => [w.id, localizedText(w, lang).name])),
    [workouts, lang],
  );
  const date = useMemo(
    () => new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }),
    [lang],
  );
  const rides = recentRides(logs, all ? logs.length : HISTORY_LIMIT);
  const nameOf = (r: SessionLog): string => names.get(r.workoutId) ?? t('profile.unknownWorkout');
  return (
    <Card className={styles.card} data-testid="profile-history">
      <span className={styles.eyebrow} ref={title} tabIndex={-1}>
        {t('profile.history')}
      </span>
      {rides.length === 0 ? (
        <p className={styles.lead}>{t('profile.historyEmpty')}</p>
      ) : (
        <ul className={styles.list}>
          {rides.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                className={`${styles.row} ${styles.ride}`}
                aria-haspopup="dialog"
                onClick={() => {
                  setDeleted(false);
                  setOpen(r);
                }}
              >
                <span className={styles.rowMain}>{nameOf(r)}</span>
                <span className={styles.rowSide}>
                  {t('profile.historyRow', {
                    date: date.format(new Date(r.endedAt)),
                    minutes: Math.round(r.riddenSec / 60),
                  })}{' '}
                  <span aria-hidden="true">›</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!all && logs.length > HISTORY_LIMIT && (
        <Button variant="text" onClick={() => setAll(true)}>
          {t('profile.historyAll', { n: logs.length })}
        </Button>
      )}
      <span role="status" className={styles.note}>
        {deleted && t('profile.ride.deleted')}
      </span>
      {open && (
        <RideDetails
          key={open.id}
          ride={open}
          name={nameOf(open)}
          players={players}
          onClose={() => setOpen(undefined)}
          onDeleted={(id) => {
            setOpen(undefined);
            setDeleted(true);
            onDeleted(id);
            // The row that had the focus is gone.
            title.current?.focus();
          }}
        />
      )}
    </Card>
  );
}

function Month({ logs }: { logs: readonly SessionLog[] }) {
  const t = useT();
  const [lang] = useLang();
  const [now] = useState(() => new Date());
  const month = new Intl.DateTimeFormat(lang, { month: 'long' }).format(now);
  const { rides, riddenSec } = monthSummary(logs, now);
  return (
    <Card className={styles.card} data-testid="profile-month">
      <span className={styles.eyebrow}>{month}</span>
      <div className={styles.num}>
        {t('profile.monthValue', { rides, time: formatDuration(riddenSec) })}
      </div>
    </Card>
  );
}

function People({ players, me }: { players: readonly Player[]; me: Player | undefined }) {
  const t = useT();
  const others = players.filter((p) => !p.isMe && p.id !== me?.id);
  return (
    <Card className={styles.card} data-testid="profile-people">
      <span className={styles.eyebrow}>{t('profile.people')}</span>
      <ul className={styles.list}>
        {me && (
          <li className={styles.row}>
            <span className={styles.rowMain}>
              {me.name} <span className={styles.mut}>{t('profile.me')}</span>
            </span>
            <span className={styles.rowSide}>
              {me.ftpGuess ? t('profile.peopleNoFtp') : t('profile.peopleFtp', { ftp: me.ftp })}
            </span>
          </li>
        )}
        {others.map((p) => (
          <li key={p.id} className={styles.row}>
            <span className={styles.rowMain}>{p.name}</span>
            <span className={styles.rowSide}>
              {p.ftpGuess ? t('profile.peopleNoFtp') : t('profile.peopleFtp', { ftp: p.ftp })}
            </span>
          </li>
        ))}
      </ul>
      {others.length === 0 && <p className={styles.note}>{t('profile.peopleEmpty')}</p>}
      <Link to="/players" className={`${styles.link} ${styles.alone}`}>
        {t('profile.managePeople')} ›
      </Link>
    </Card>
  );
}
