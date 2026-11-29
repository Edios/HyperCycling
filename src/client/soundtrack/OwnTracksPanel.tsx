import { useMemo, useState, type FormEvent } from 'react';
import { BPM_MAX, BPM_MIN } from '../../domain/bpm-match';
import type { CatalogTrack, TrackEnergy } from '../../domain/soundtrack-catalog';
import { OWN_SHARES, type OwnShare } from '../../domain/soundtrack-plan';
import { useT } from '../i18n';
import { formatClock } from '../training/format';
import { loadSoundtrackCatalog } from '../data/soundtrack-catalog';
import { Button } from '../ui/Button';
import { Disclosure } from '../ui/Disclosure';
import { Field } from '../ui/Field';
import { Segmented } from '../ui/Segmented';
import { Toggle } from '../ui/Toggle';
import { parseYoutubeUrl } from '../youtube/parseYoutubeUrl';
import { addOwnTrack, removeOwnTrack, useOwnTracks, type AddOwnResult } from './own-tracks';
import styles from './SoundtrackWizard.module.css';

const ENERGIES: TrackEnergy[] = [1, 2, 3, 4, 5];
const SHARE_LABEL = { few: 'shareFew', half: 'shareHalf', most: 'shareMost' } as const;

/** "3:45" or "225" as seconds; undefined when it is neither. */
export function parseLength(raw: string): number | undefined {
  const s = raw.trim();
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(s);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  if (/^\d{2,4}$/.test(s)) return Number(s);
  return undefined;
}

type FormError =
  'errLink' | 'errTitle' | 'errTempo' | 'errLength' | 'errStartNoLength' | 'errStartLate';
/** A start this close to the end leaves too little of the song to plan with. */
const MIN_PLAY_SEC = 30;
/** The catalog songs by their video ids (the rider's own songs left out: they are not "the catalog"). */
function catalogByVideo(catalog: readonly CatalogTrack[]): Map<string, CatalogTrack> {
  const out = new Map<string, CatalogTrack>();
  for (const c of catalog) {
    if (c.own === true) continue;
    for (const u of c.youtube) if (!out.has(u.id)) out.set(u.id, c);
  }
  return out;
}

const catalogName = (c: CatalogTrack): string => `${c.artist} – ${c.title}`;

const RESULT_ERROR: Record<
  Exclude<AddOwnResult, 'added'>,
  'errDuplicate' | 'errFull' | 'errSave'
> = {
  duplicate: 'errDuplicate',
  full: 'errFull',
  failed: 'errSave',
};

/**
 * Step 1 of the wizard, "My songs" (Soundtrack Match PR 6): the switch that lets the planner take
 * the rider's own songs, "How many of my songs" while it is on, their list, and a form to add
 * one (a YouTube link, a title, a typed tempo; energy and length optional). Nothing is looked up
 * online.
 */
export function OwnTracksPanel({
  use,
  onUseChange,
  share = 'half',
  onShareChange,
  catalog = [],
}: {
  use: boolean;
  onUseChange: (use: boolean) => void;
  /** "How many of my songs": shown while the switch is on and there are songs. */
  share?: OwnShare;
  onShareChange?: (share: OwnShare) => void;
  /** The song catalog: a video already in it is not added again (it plays from there). */
  catalog?: readonly CatalogTrack[];
}) {
  const t = useT();
  const tracks = useOwnTracks((s) => s.tracks);
  const byVideo = useMemo(() => catalogByVideo(catalog), [catalog]);
  const [removeError, setRemoveError] = useState(false);

  const remove = async (id: string): Promise<void> => {
    setRemoveError(false);
    if (!(await removeOwnTrack(id))) setRemoveError(true);
  };

  const energyLabel = useEnergyLabel();

  return (
    <div className={styles.own}>
      <Disclosure
        title={t('soundtrack.own.title')}
        summary={tracks.length > 0 ? t('soundtrack.own.summary', { n: tracks.length }) : undefined}
        testId="soundtrack-own"
        defaultOpen={use && tracks.length > 0}
      >
        <Toggle
          label={t('soundtrack.own.use')}
          checked={use && tracks.length > 0}
          disabled={tracks.length === 0}
          onChange={onUseChange}
        />
        <p className={styles.help}>{t('soundtrack.own.useHelp')}</p>
        {use && tracks.length > 0 && onShareChange && (
          <div className={styles.continuity} data-testid="soundtrack-own-share">
            <Segmented
              label={t('soundtrack.own.share')}
              value={share}
              options={OWN_SHARES.map((value) => ({
                value,
                label: t(`soundtrack.own.${SHARE_LABEL[value]}`),
              }))}
              onChange={onShareChange}
            />
            <p className={styles.help}>{t('soundtrack.own.shareHelp')}</p>
          </div>
        )}
        {tracks.length === 0 ? (
          <p className={styles.help}>{t('soundtrack.own.empty')}</p>
        ) : (
          <ul className={styles.ownList} aria-label={t('soundtrack.own.list')}>
            {tracks.map((tr) => {
              // A song added before the catalog check: the planner plays the catalog's one instead.
              const inCatalog = byVideo.get(tr.youtubeId);
              return (
                <li key={tr.id} data-testid="soundtrack-own-song">
                  <span className={styles.ownName}>
                    {tr.artist ? `${tr.artist} – ${tr.title}` : tr.title}
                  </span>
                  <span className={styles.ownMeta}>
                    {t('soundtrack.own.bpm', { bpm: tr.bpm })}
                    {tr.energy !== undefined ? ` · ${energyLabel(tr.energy)}` : ''}
                  </span>
                  {inCatalog && (
                    <span className={styles.ownNote}>
                      {t('soundtrack.own.inCatalog', { name: catalogName(inCatalog) })}
                    </span>
                  )}
                  <Button
                    aria-label={t('soundtrack.own.removeLabel', { title: tr.title })}
                    onClick={() => void remove(tr.id)}
                  >
                    {t('soundtrack.own.remove')}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        {removeError && (
          <p className={styles.ownError} role="alert">
            {t('soundtrack.own.errRemove')}
          </p>
        )}
        <OwnTrackForm
          catalog={catalog}
          onAdded={(first) => {
            // The first song turns "use my songs" on: that is why it was added.
            if (first) onUseChange(true);
          }}
        />
      </Disclosure>
    </div>
  );
}

/** "4: strong": the energy level with its word. */
function useEnergyLabel(): (n: TrackEnergy) => string {
  const t = useT();
  return (n) => t('soundtrack.own.energyLevel', { n, label: t(`soundtrack.own.energy${n}`) });
}

/**
 * The form that adds one own song: a YouTube link, a title, a typed tempo; artist, energy and
 * length optional. Nothing is looked up online. Shared by the wizard and the Music tab.
 */
export function OwnTrackForm({
  catalog = [],
  onAdded,
}: {
  /** The song catalog: a video already in it is not added again (it plays from there). */
  catalog?: readonly CatalogTrack[];
  /** After a song was added; `first` when it is the rider's first own song. */
  onAdded?: (first: boolean) => void;
}) {
  const t = useT();
  const tracks = useOwnTracks((s) => s.tracks);
  const energyLabel = useEnergyLabel();
  const [link, setLink] = useState('');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [bpm, setBpm] = useState('');
  const [energy, setEnergy] = useState('');
  const [length, setLength] = useState('');
  const [errors, setErrors] = useState<Partial<Record<FormError, true>>>({});
  // The start the last check read from the link: the error names it even if the link changes.
  const [checkedStart, setCheckedStart] = useState(0);
  const byVideo = useMemo(() => catalogByVideo(catalog), [catalog]);
  const [status, setStatus] = useState<{ text: string; error: boolean } | undefined>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const video = parseYoutubeUrl(link);
    const tempo = Number(bpm.replace(',', '.'));
    const len = length.trim() === '' ? undefined : parseLength(length);
    const next: Partial<Record<FormError, true>> = {};
    if (!video) next.errLink = true;
    if (title.trim() === '') next.errTitle = true;
    if (bpm.trim() === '' || !(tempo >= BPM_MIN && tempo <= BPM_MAX)) next.errTempo = true;
    if (length.trim() !== '' && (len === undefined || len < 30 || len > 3600))
      next.errLength = true;
    // A link with a start time: without the length the plan would guess (3:30) how much plays.
    const start = video?.startSec ?? 0;
    if (start > 0 && !next.errLength) {
      if (len === undefined) next.errStartNoLength = true;
      else if (start > len - MIN_PLAY_SEC) next.errStartLate = true;
    }
    setErrors(next);
    setCheckedStart(start);
    setStatus(undefined);
    if (!video || Object.keys(next).length > 0) return;
    setBusy(true);
    // Before the catalog is there (none given yet), wait for it: the check must not be skipped.
    const known =
      byVideo.size > 0 ? byVideo : catalogByVideo(await loadSoundtrackCatalog().catch(() => []));
    const inCatalog = known.get(video.videoId);
    if (inCatalog) {
      setBusy(false);
      setStatus({
        text: t('soundtrack.own.errInCatalog', { name: catalogName(inCatalog) }),
        error: true,
      });
      return;
    }
    const result = await addOwnTrack({
      youtubeId: video.videoId,
      title,
      artist,
      bpm: tempo,
      energy: energy === '' ? undefined : (Number(energy) as TrackEnergy),
      durationSec: len,
      startSec: video.startSec > 0 ? video.startSec : undefined,
    });
    setBusy(false);
    if (result === 'added') {
      setStatus({ text: t('soundtrack.own.added', { title: title.trim() }), error: false });
      setLink('');
      setTitle('');
      setArtist('');
      setBpm('');
      setEnergy('');
      setLength('');
      onAdded?.(tracks.length === 0);
    } else {
      setStatus({ text: t(`soundtrack.own.${RESULT_ERROR[result]}`), error: true });
    }
  };

  return (
    <form className={styles.ownForm} onSubmit={(e) => void submit(e)} noValidate>
      <Field
        label={t('soundtrack.own.link')}
        hint={t('soundtrack.own.linkHint')}
        error={errors.errLink ? t('soundtrack.own.errLink') : undefined}
      >
        {(id) => (
          <input
            id={id}
            type="url"
            inputMode="url"
            autoComplete="off"
            value={link}
            data-testid="soundtrack-own-link"
            onChange={(e) => setLink(e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t('soundtrack.own.songTitle')}
        error={errors.errTitle ? t('soundtrack.own.errTitle') : undefined}
      >
        {(id) => (
          <input
            id={id}
            maxLength={120}
            value={title}
            data-testid="soundtrack-own-title"
            onChange={(e) => setTitle(e.target.value)}
          />
        )}
      </Field>
      <Field label={t('soundtrack.own.artist')}>
        {(id) => (
          <input
            id={id}
            maxLength={120}
            value={artist}
            data-testid="soundtrack-own-artist"
            onChange={(e) => setArtist(e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t('soundtrack.own.tempo')}
        hint={t('soundtrack.own.tempoHint')}
        error={
          errors.errTempo ? t('soundtrack.own.errTempo', { min: BPM_MIN, max: BPM_MAX }) : undefined
        }
      >
        {(id) => (
          <input
            id={id}
            inputMode="decimal"
            value={bpm}
            data-testid="soundtrack-own-bpm"
            onChange={(e) => setBpm(e.target.value)}
          />
        )}
      </Field>
      <Field label={t('soundtrack.own.energy')}>
        {(id) => (
          <select
            id={id}
            value={energy}
            data-testid="soundtrack-own-energy"
            onChange={(e) => setEnergy(e.target.value)}
          >
            <option value="">{t('soundtrack.own.energyAuto')}</option>
            {ENERGIES.map((n) => (
              <option key={n} value={String(n)}>
                {energyLabel(n)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field
        label={t('soundtrack.own.length')}
        hint={t('soundtrack.own.lengthHint')}
        error={
          errors.errLength
            ? t('soundtrack.own.errLength')
            : errors.errStartNoLength || errors.errStartLate
              ? t(
                  errors.errStartLate
                    ? 'soundtrack.own.errStartLate'
                    : 'soundtrack.own.errStartNoLength',
                  { start: formatClock(checkedStart) },
                )
              : undefined
        }
      >
        {(id) => (
          <input
            id={id}
            inputMode="numeric"
            placeholder="3:45"
            value={length}
            data-testid="soundtrack-own-length"
            onChange={(e) => setLength(e.target.value)}
          />
        )}
      </Field>
      <Button type="submit" disabled={busy} data-testid="soundtrack-own-add">
        {t('soundtrack.own.add')}
      </Button>
      {status && (
        <p
          className={status.error ? styles.ownError : styles.help}
          role={status.error ? 'alert' : 'status'}
        >
          {status.text}
        </p>
      )}
    </form>
  );
}
