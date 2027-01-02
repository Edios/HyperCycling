import { useEffect, useId, useMemo, useRef, useState, type Dispatch } from 'react';
import { BPM_MAX, BPM_MIN, cadenceOfBpmRange, slotCadence } from '../../domain/bpm-match';
import type { Lang } from '../../domain/lang';
import { preferredKindAt } from '../../domain/soundtrack-plan';
import {
  cooldownBlockOf,
  slotTracks,
  trackPlaySec,
  type SongSlot,
  type TrackRef,
  type Workout,
} from '../../domain/workout';
import { songHint } from '../data/localized';
import type { SongCandidate } from '../music/bpmLookup';
import { SlotQueue } from '../music/SlotQueue';
import { FitSong } from './FitSong';
import { SongFinder } from './SongFinder';
import { SuggestedChips } from './SuggestedChips';
import { toTrackRef, type LibraryTrack } from '../music/library/library';
import { useT } from '../i18n';
import { parseClock, parseTrackUrl } from '../music/parse-track-url';
import { lookupSpotifyTrack } from '../music/spotify/track-info';
import { applyYoutubeCheck, checkYoutubeEmbeddable } from '../music/youtube-check';
import { formatClock } from '../training/format';
import { Button } from '../ui/Button';
import type { EditorAction } from './editor-state';
import { blockTotalSec } from './model';
import { axisBox, laneAxis } from './music-lane-layout';
import styles from './SongSection.module.css';
import { Icon } from '../ui/Icon';

type Active = { kind: 'song'; id: string } | { kind: 'cooldown' } | undefined;

export interface SongSectionProps {
  workout: Workout;
  selectedId: string | undefined;
  readOnly: boolean;
  lang: Lang;
  dispatch: Dispatch<EditorAction>;
}

interface Span {
  start: number;
  len: number;
}

function spanOf(w: Workout, firstId: string, lastId: string): Span | undefined {
  const a = w.blocks.findIndex((b) => b.id === firstId);
  const z = w.blocks.findIndex((b) => b.id === lastId);
  if (a < 0 || z < a) return undefined;
  const sec = (bs: Workout['blocks']): number => bs.reduce((s, b) => s + blockTotalSec(b), 0);
  return { start: sec(w.blocks.slice(0, a)), len: sec(w.blocks.slice(a, z + 1)) };
}

function trackUrl(track: TrackRef): string {
  return track.provider === 'spotify'
    ? `spotify:track:${track.id}`
    : `https://youtu.be/${track.id}`;
}

/** Link + start time -> pinned track (with the same async title / embeddable checks as a cue). */
function TrackPin({
  track,
  getTrack,
  onPlace,
  onClear,
  readOnly,
  testId,
  label,
}: {
  label?: string;
  track: TrackRef | undefined;
  getTrack: () => TrackRef | undefined;
  onPlace: (t: TrackRef) => void;
  onClear: () => void;
  readOnly: boolean;
  testId: string;
}) {
  const t = useT();
  const urlId = useId();
  const [url, setUrl] = useState(track ? trackUrl(track) : '');
  const [start, setStart] = useState(formatClock(track?.startAtSec ?? 0));
  const [touched, setTouched] = useState(false);
  const parsed = parseTrackUrl(url);
  const startSec = parseClock(start);
  const urlError = touched && url.trim() !== '' && !parsed;

  const pin = (): void => {
    setTouched(true);
    if (!parsed || startSec === undefined) return;
    const same = track?.provider === parsed.provider && track.id === parsed.id;
    // The same link keeps all that is known about the recording (length, tempo, song parts).
    const next: TrackRef = same
      ? { ...track, startAtSec: startSec }
      : { provider: parsed.provider, id: parsed.id, title: '', startAtSec: startSec };
    onPlace(next);
    if (next.title) return;
    if (next.provider === 'spotify') {
      void lookupSpotifyTrack(next.id).then((info) => {
        const now = getTrack();
        if (!info || !now || now.id !== next.id || now.title) return;
        onPlace({
          ...now,
          title: info.title,
          ...(info.artist ? { artist: info.artist } : {}),
          ...(info.durationSec !== undefined && now.durationSec === undefined
            ? { durationSec: info.durationSec }
            : {}),
        });
      });
    } else {
      void checkYoutubeEmbeddable(next.id).then((check) => {
        const now = getTrack();
        if (!now || now.id !== next.id) return;
        const checked = applyYoutubeCheck(now, check);
        if (checked !== now) onPlace(checked);
      });
    }
  };

  return (
    <div className={styles.group} data-testid={testId}>
      <label htmlFor={urlId}>{label ?? t('editor.inspector.track')}</label>
      {track && (
        <small className={styles.cap}>
          {track.title ? `${track.title} · ` : ''}
          {t('editor.inspector.pinned', {
            provider: track.provider === 'spotify' ? 'Spotify' : 'YouTube',
            time: formatClock(track.startAtSec),
          })}
        </small>
      )}
      {!readOnly && (
        <>
          <input
            id={urlId}
            data-testid={`${testId}-url`}
            placeholder={t('editor.inspector.trackUrl')}
            value={url}
            aria-invalid={urlError ? true : undefined}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && pin()}
          />
          {urlError && (
            <small role="alert" className={styles.err}>
              {t('editor.inspector.trackError')}
            </small>
          )}
          <label className={styles.inline}>
            <span>{t('editor.inspector.trackStart')}</span>
            <input
              data-testid={`${testId}-start`}
              value={start}
              aria-invalid={start.trim() !== '' && startSec === undefined ? true : undefined}
              onChange={(e) => setStart(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && pin()}
            />
          </label>
          <div className={styles.row}>
            <Button onClick={pin}>{t('editor.inspector.trackAdd')}</Button>
            {track && (
              <Button
                onClick={() => {
                  onClear();
                  setUrl('');
                  setStart('0:00');
                }}
              >
                {t('editor.inspector.trackClear')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Cadence a slot calls for: its wanted tempo range (2 BPM = 1 RPM) when that is a rideable
 * cadence, else its first block's RPM. */
function slotRpm(w: Workout, song: SongSlot): number | undefined {
  return slotCadence(song.bpm, blockRpm(w, song));
}

function blockRpm(w: Workout, song: SongSlot): number | undefined {
  const a = w.blocks.findIndex((b) => b.id === song.firstBlockId);
  const z = w.blocks.findIndex((b) => b.id === song.lastBlockId);
  const find = (bs: Workout['blocks']): number | undefined => {
    for (const b of bs) {
      const v = b.kind === 'repeat' ? find(b.blocks) : b.rpm;
      if (v !== undefined) return v;
    }
    return undefined;
  };
  return a < 0 || z < a ? undefined : find(w.blocks.slice(a, z + 1));
}

function parseBpm(text: string): number | undefined {
  if (!/^\d{2,3}$/.test(text.trim())) return undefined;
  const v = Number(text);
  return v >= BPM_MIN && v <= BPM_MAX ? v : undefined;
}

function SongPanel({
  workout,
  song,
  index,
  readOnly,
  lang,
  dispatch,
}: {
  workout: Workout;
  song: SongSlot;
  index: number;
  readOnly: boolean;
  lang: Lang;
  dispatch: Dispatch<EditorAction>;
}) {
  const t = useT();
  // The planner's relation where the song starts (2x in the warm-up and cool-down).
  const prefer = useMemo(
    () => preferredKindAt(workout, song.firstBlockId),
    [workout, song.firstBlockId],
  );
  const shownHint = readOnly ? (songHint(workout, song, lang) ?? '') : (song.hint ?? '');
  const [hint, setHint] = useState(shownHint);
  const [lo, setLo] = useState(song.bpm ? String(song.bpm[0]) : '');
  const [hi, setHi] = useState(song.bpm ? String(song.bpm[1]) : '');
  const ref = useRef(workout);
  useEffect(() => {
    ref.current = workout;
  });
  const loV = parseBpm(lo);
  const hiV = parseBpm(hi);
  const bad =
    (lo.trim() !== '' || hi.trim() !== '') && (loV === undefined || hiV === undefined || loV > hiV);
  const slotWindow = song.bpm ? cadenceOfBpmRange(song.bpm) : undefined;
  const commitBpm = (): void => {
    if (lo.trim() === '' && hi.trim() === '') {
      if (song.bpm) dispatch({ type: 'updateSong', id: song.id, patch: { bpm: null } });
      return;
    }
    if (bad || loV === undefined || hiV === undefined) return;
    if (song.bpm?.[0] === loV && song.bpm[1] === hiV) return;
    dispatch({ type: 'updateSong', id: song.id, patch: { bpm: [loV, hiV] } });
  };
  const span = spanOf(workout, song.firstBlockId, song.lastBlockId);
  const queue = slotTracks(song);
  // One plain block under the song can take the song's length; a series or several blocks cannot.
  const only =
    song.firstBlockId === song.lastBlockId
      ? workout.blocks.find((b) => b.id === song.firstBlockId)
      : undefined;
  const songSec = queue.reduce<number | undefined>((sum, tr) => {
    const sec = trackPlaySec(tr);
    return sum === undefined || sec === undefined ? undefined : sum + sec;
  }, 0);
  const isRest = song.lastBlockId === cooldownBlockOf(workout)?.id;
  const latestSlot = (): SongSlot | undefined => ref.current.songs?.find((x) => x.id === song.id);
  const hintId = useId();
  /** A found song names the slot; an empty tempo range takes the song's tempo (still editable). */
  const pick = (hit: SongCandidate): void => {
    const name = (hit.artist ? `${hit.artist} – ${hit.title}` : hit.title).slice(0, 200);
    setHint(name);
    const patch: { hint: string; bpm?: [number, number] } = { hint: name };
    if (!song.bpm) {
      patch.bpm = [hit.bpm, hit.bpm];
      setLo(String(hit.bpm));
      setHi(String(hit.bpm));
    }
    dispatch({ type: 'updateSong', id: song.id, patch });
  };
  /** A suggested song does what 'Find a song' does and pins the track as well. */
  const pickSuggested = (lt: LibraryTrack): void => {
    const name = (lt.artist ? `${lt.artist} – ${lt.title}` : lt.title).slice(0, 200);
    setHint(name);
    const patch: { hint: string; bpm?: [number, number]; track: TrackRef } = {
      hint: name,
      track: toTrackRef(lt, 0),
    };
    if (!song.bpm && lt.bpm !== undefined) {
      patch.bpm = [lt.bpm, lt.bpm];
      setLo(String(lt.bpm));
      setHi(String(lt.bpm));
    }
    dispatch({ type: 'updateSong', id: song.id, patch });
  };
  return (
    <div className={styles.panel} data-testid="song-panel">
      <div className={styles.panelHead}>
        <strong>{t('editor.songs.song', { n: index + 1 })}</strong>
        {span && <span>{formatClock(span.len)}</span>}
      </div>
      {!readOnly && (
        <div className={styles.row} role="group" aria-label={t('editor.songs.range')}>
          {(
            [
              ['start', 1, 'editor.songs.startEarlier', '◂+'],
              ['start', -1, 'editor.songs.startLater', '▸−'],
              ['end', -1, 'editor.songs.endEarlier', '◂−'],
              ['end', 1, 'editor.songs.endLater', '▸+'],
            ] as const
          ).map(([edge, delta, key, glyph]) => (
            <button
              key={key}
              type="button"
              className={styles.step}
              title={t(key)}
              aria-label={t(key)}
              data-testid={`song-${edge}-${delta > 0 ? 'plus' : 'minus'}`}
              onClick={() => dispatch({ type: 'resizeSong', id: song.id, edge, delta })}
            >
              {glyph}
            </button>
          ))}
        </div>
      )}
      <div className={styles.group}>
        <label htmlFor={hintId}>{t('editor.songs.hint')}</label>
        <input
          id={hintId}
          data-testid="song-hint"
          maxLength={200}
          readOnly={readOnly}
          value={hint}
          onChange={(e) => setHint(e.target.value)}
          onBlur={() => {
            if (!readOnly && hint !== (song.hint ?? ''))
              dispatch({ type: 'updateSong', id: song.id, patch: { hint } });
          }}
        />
      </div>
      <div className={styles.group}>
        <span>{t('editor.songs.bpm')}</span>
        <div className={styles.row}>
          <input
            aria-label={t('editor.songs.bpmMin')}
            data-testid="song-bpm-min"
            inputMode="numeric"
            readOnly={readOnly}
            value={lo}
            aria-invalid={bad ? true : undefined}
            onChange={(e) => setLo(e.target.value)}
            onBlur={commitBpm}
          />
          <span aria-hidden="true">–</span>
          <input
            aria-label={t('editor.songs.bpmMax')}
            data-testid="song-bpm-max"
            inputMode="numeric"
            readOnly={readOnly}
            value={hi}
            aria-invalid={bad ? true : undefined}
            onChange={(e) => setHi(e.target.value)}
            onBlur={commitBpm}
          />
        </div>
        {bad && (
          <small role="alert" className={styles.err}>
            {t('editor.songs.bpmError', { min: BPM_MIN, max: BPM_MAX })}
          </small>
        )}
        {!bad && slotWindow && (
          <small className={styles.cap} data-testid="song-cadence">
            {slotWindow[0] === slotWindow[1]
              ? t('editor.cadence.slotOne', { rpm: slotWindow[0] })
              : t('editor.cadence.slotRange', { lo: slotWindow[0], hi: slotWindow[1] })}
          </small>
        )}
      </div>
      {!readOnly && (
        <SuggestedChips rpm={slotRpm(workout, song)} prefer={prefer} onPick={pickSuggested} />
      )}
      {!readOnly && <SongFinder rpm={slotRpm(workout, song)} prefer={prefer} onPick={pick} />}
      <TrackPin
        key={queue[0] ? `${queue[0].id}:${queue[0].title}` : 'none'}
        track={queue[0]}
        getTrack={() => slotTracks(latestSlot() ?? {})[0]}
        onPlace={(track) => dispatch({ type: 'updateSong', id: song.id, patch: { track } })}
        onClear={() => dispatch({ type: 'updateSong', id: song.id, patch: { track: null } })}
        readOnly={readOnly}
        testId="song-track"
      />
      {!readOnly && queue.length > 0 && only && only.kind !== 'repeat' && (
        <FitSong
          songSec={songSec}
          blockSec={only.durationSec}
          onFit={(durationSec) =>
            dispatch({ type: 'updateBlock', id: only.id, patch: { durationSec } })
          }
        />
      )}
      {queue.length > 0 && (
        <div className={styles.group} data-testid="song-queue-group">
          <span>{t('slotQueue.title')}</span>
          <SlotQueue
            tracks={queue}
            slotSec={span?.len ?? 0}
            targetBpm={song.bpm ? (song.bpm[0] + song.bpm[1]) / 2 : undefined}
            rest={isRest}
            onChange={
              readOnly
                ? () => undefined
                : (tracks) => dispatch({ type: 'updateSong', id: song.id, patch: { tracks } })
            }
            testId="song-queue"
          />
        </div>
      )}
      {!readOnly && queue.length > 0 && (
        <TrackPin
          key={`add:${queue.length}`}
          track={undefined}
          getTrack={() => slotTracks(latestSlot() ?? {}).at(-1)}
          onPlace={(track) => {
            const cur = slotTracks(latestSlot() ?? {});
            const last = cur.at(-1);
            const next =
              last && last.id === track.id ? [...cur.slice(0, -1), track] : [...cur, track];
            dispatch({ type: 'updateSong', id: song.id, patch: { tracks: next } });
          }}
          onClear={() => undefined}
          readOnly={readOnly}
          testId="song-queue-add"
          label={t('editor.songs.queueAdd')}
        />
      )}
      {!readOnly && (
        <Button onClick={() => dispatch({ type: 'removeSong', id: song.id })}>
          {t('editor.songs.remove')}
        </Button>
      )}
    </div>
  );
}

/** Lanes under the timeline: song slots (M16) and the cooldown track (M19c). */
export function SongSection({ workout, selectedId, readOnly, lang, dispatch }: SongSectionProps) {
  const t = useT();
  const [active, setActive] = useState<Active>(undefined);
  const total = workout.blocks.reduce((s, b) => s + blockTotalSec(b), 0);
  const songs = useMemo(() => workout.songs ?? [], [workout.songs]);
  const cooldown = cooldownBlockOf(workout);
  const wantNew = useRef(false);
  const latest = useRef(workout);
  useEffect(() => {
    latest.current = workout;
  });
  const seen = useRef(new Set(songs.map((s) => s.id)));
  useEffect(() => {
    const fresh = songs.find((s) => !seen.current.has(s.id));
    seen.current = new Set(songs.map((s) => s.id));
    if (fresh && wantNew.current) {
      wantNew.current = false;
      setActive({ kind: 'song', id: fresh.id });
    }
  }, [songs]);

  const selTop = selectedId
    ? workout.blocks.find(
        (b) =>
          b.id === selectedId || (b.kind === 'repeat' && b.blocks.some((c) => c.id === selectedId)),
      )?.id
    : undefined;
  const selIndex = workout.blocks.findIndex((b) => b.id === selTop);
  const covered = (i: number): boolean =>
    songs.some((s) => {
      const a = workout.blocks.findIndex((b) => b.id === s.firstBlockId);
      const z = workout.blocks.findIndex((b) => b.id === s.lastBlockId);
      return i >= a && i <= z;
    });
  const canAdd = !readOnly && selTop !== undefined && selIndex >= 0 && !covered(selIndex);

  if (total === 0) return null;
  if (readOnly && songs.length === 0 && !workout.cooldownTrack) return null;

  const axis = laneAxis(workout);
  const activeSong = active?.kind === 'song' ? songs.findIndex((s) => s.id === active.id) : -1;
  const ghostSpan = canAdd && selTop ? spanOf(workout, selTop, selTop) : undefined;
  const coolSpan = cooldown ? spanOf(workout, cooldown.id, cooldown.id) : undefined;
  const cool = workout.cooldownTrack;
  const coolOn = active?.kind === 'cooldown';

  return (
    <section
      className={styles.section}
      data-testid="song-section"
      aria-label={t('editor.songs.title')}
    >
      {songs.length > 0 && <div className={styles.laneLabel}>{t('editor.songs.title')}</div>}
      <div className={styles.lane} data-testid="song-lane" hidden={songs.length === 0}>
        {songs.map((s, i) => {
          const span = spanOf(workout, s.firstBlockId, s.lastBlockId);
          if (!span) return null;
          const on = active?.kind === 'song' && active.id === s.id;
          const name = s.track?.title || (readOnly ? songHint(workout, s, lang) : s.hint) || '';
          return (
            <button
              key={s.id}
              type="button"
              data-testid="song-pill"
              aria-pressed={on}
              className={`${styles.pill} ${on ? styles.on : ''}`}
              style={axisBox(axis, span.start, span.start + span.len)}
              onClick={() => setActive(on ? undefined : { kind: 'song', id: s.id })}
            >
              {s.track ? <Icon name="music" size={12} /> : null}
              {s.track ? ' ' : ''}
              {i + 1}
              {name ? ` · ${name}` : ''}
            </button>
          );
        })}
      </div>
      {cooldown && coolSpan && cool && (
        <>
          <div className={styles.laneLabel}>{t('editor.songs.cooldown')}</div>
          <div className={styles.lane} data-testid="cooldown-lane">
            <button
              type="button"
              data-testid="cooldown-pill"
              aria-pressed={coolOn}
              className={`${styles.pill} ${coolOn ? styles.on : ''}`}
              style={axisBox(axis, coolSpan.start, coolSpan.start + coolSpan.len)}
              onClick={() => setActive(coolOn ? undefined : { kind: 'cooldown' })}
            >
              {`♫ ${cool.title || t('editor.songs.cooldownTrack')}`}
            </button>
          </div>
        </>
      )}
      {(ghostSpan || (cooldown && coolSpan && !cool && !readOnly)) && (
        <div className={styles.adds}>
          {ghostSpan && (
            <button
              type="button"
              data-testid="song-add"
              className={`${styles.add} ${styles.ghost}`}
              onClick={() => {
                if (!selTop) return;
                wantNew.current = true;
                dispatch({ type: 'addSong', blockId: selTop });
              }}
            >
              {t('editor.songs.add')}
            </button>
          )}
          {cooldown && coolSpan && !cool && !readOnly && (
            <button
              type="button"
              data-testid="cooldown-add"
              aria-pressed={coolOn}
              className={`${styles.add} ${styles.ghost} ${coolOn ? styles.on : ''}`}
              onClick={() => setActive(coolOn ? undefined : { kind: 'cooldown' })}
            >
              {t('editor.songs.cooldownAdd')}
            </button>
          )}
        </div>
      )}
      {activeSong >= 0 && songs[activeSong] && (
        <SongPanel
          key={songs[activeSong].id}
          workout={workout}
          song={songs[activeSong]}
          index={activeSong}
          readOnly={readOnly}
          lang={lang}
          dispatch={dispatch}
        />
      )}
      {coolOn && (
        <div className={styles.panel} data-testid="cooldown-panel">
          <p className={styles.note}>{t('editor.songs.cooldownNote')}</p>
          <TrackPin
            key={cool ? `${cool.id}:${cool.title}` : 'none'}
            track={cool}
            getTrack={() => latest.current.cooldownTrack}
            onPlace={(track) => dispatch({ type: 'setCooldownTrack', track })}
            onClear={() => dispatch({ type: 'setCooldownTrack', track: null })}
            readOnly={readOnly}
            testId="cooldown-track"
          />
        </div>
      )}
    </section>
  );
}
