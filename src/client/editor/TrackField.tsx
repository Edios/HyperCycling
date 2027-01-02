import { useEffect, useId, useRef, useState, type Dispatch, type RefObject } from 'react';
import type { MatchKind } from '../../domain/bpm-match';
import { trackEndSec, trackPlaySec, type TrackRef } from '../../domain/workout';
import { useT } from '../i18n';
import { toTrackRef } from '../music/library/library';
import { parseClock, parseTrackUrl } from '../music/parse-track-url';
import { lookupSpotifyTrack } from '../music/spotify/track-info';
import { applyYoutubeCheck, checkYoutubeEmbeddable } from '../music/youtube-check';
import { formatClock } from '../training/format';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { BpmField } from './BpmField';
import type { EditorAction } from './editor-state';
import { FitSong } from './FitSong';
import { SpotifySearch } from './SpotifySearch';
import { SuggestedChips } from './SuggestedChips';
import styles from './Inspector.module.css';

/** What the music lane asked for: the block's own track field, or the "next track" one. */
export type TrackFocus = false | 'track' | 'next';

export interface TrackDraft {
  url: string;
  start: string;
  /** Trimmed end (m:ss); empty = to the end of the recording. */
  end?: string;
}

function trackUrl(track: { provider: 'spotify' | 'youtube'; id: string }): string {
  return track.provider === 'spotify'
    ? `spotify:track:${track.id}`
    : `https://youtu.be/${track.id}`;
}

/** The track pinned to a block: link, trim, tempo, suggestions and what plays after it. */
export function TrackField({
  blockId,
  cue,
  queue,
  rpm,
  prefer,
  getCue,
  dispatch,
  focusRequested,
  onFocused,
  draft,
  onDraft,
  blockSec,
}: {
  blockId: string;
  cue: TrackRef | undefined;
  /** Tracks that play right after the cue's track. */
  queue: TrackRef[];
  /** Cadence of the block this track is pinned to (for the BPM hint). */
  rpm: number | undefined;
  /** The relation the planner plays in that block (2x in the warm-up, …). */
  prefer?: MatchKind;
  /** The cue as it is now (after any later edits); used when an async check finishes. */
  getCue: () => TrackRef | undefined;
  dispatch: Dispatch<EditorAction>;
  focusRequested: TrackFocus;
  onFocused: () => void;
  draft: TrackDraft | undefined;
  onDraft: (d: TrackDraft | undefined) => void;
  /** Length of the block when it may be fitted to the song (not inside a series). */
  blockSec?: number | undefined;
}) {
  const input = useRef<HTMLInputElement>(null);
  const nextInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focusRequested) return;
    (focusRequested === 'next' && nextInput.current ? nextInput : input).current?.focus();
    onFocused();
  }, [focusRequested, onFocused]);
  const t = useT();
  const urlId = useId();
  const url = draft?.url ?? (cue ? trackUrl(cue) : '');
  const start = draft?.start ?? formatClock(cue?.startAtSec ?? 0);
  const end =
    draft?.end ??
    (cue?.endAtSec !== undefined ? formatClock(trackEndSec(cue) ?? cue.endAtSec) : '');
  const [touched, setTouched] = useState(false);
  const parsed = parseTrackUrl(url);
  const startSec = parseClock(start);
  const endSec = end.trim() === '' ? null : parseClock(end);
  const urlError = touched && url.trim() !== '' && !parsed;
  const startError = start.trim() !== '' && startSec === undefined;
  const endError =
    endSec === undefined || (endSec !== null && startSec !== undefined && endSec <= startSec);
  const draftOf = (patch: Partial<TrackDraft>): TrackDraft => ({ url, start, end, ...patch });
  const providerName = (p: 'spotify' | 'youtube'): string =>
    p === 'spotify' ? 'Spotify' : 'YouTube';

  const onUrl = (value: string): void => {
    const next = parseTrackUrl(value);
    // A link that carries a start time (YouTube ?t=) fills the start field while it is untouched.
    const fill =
      next?.startAtSec !== undefined && (parseClock(start) ?? 0) === 0
        ? formatClock(next.startAtSec)
        : start;
    onDraft(draftOf({ url: value, start: fill }));
  };

  const place = (track: TrackRef): void => {
    dispatch({ type: 'setCue', blockId, rep: 1, track });
    onDraft(undefined);
    if (track.provider === 'spotify') {
      // A pasted link carries no name: look it up, and fill it in only while the cue is still
      // this track and still untitled (the user may have changed it meanwhile).
      if (track.title) return;
      void lookupSpotifyTrack(track.id).then((info) => {
        if (!info) return;
        const now = getCue();
        if (!now || now.provider !== 'spotify' || now.id !== track.id || now.title) return;
        dispatch({
          type: 'setCue',
          blockId,
          rep: 1,
          track: {
            ...now,
            title: info.title,
            ...(info.artist ? { artist: info.artist } : {}),
            ...(info.durationSec !== undefined && now.durationSec === undefined
              ? { durationSec: info.durationSec }
              : {}),
          },
        });
      });
      return;
    }
    if (track.provider !== 'youtube') return;
    // Ask YouTube whether the video can be embedded, and fill in its title. The pin stays either
    // way (the IFrame player reports the truth at playback); a blocked video only gets a mark.
    void checkYoutubeEmbeddable(track.id).then((check) => {
      // Pinning remounts this field, so the current cue is read from the workout, not from here.
      const now = getCue();
      if (!now || now.provider !== 'youtube' || now.id !== track.id) return;
      const checked = applyYoutubeCheck(now, check);
      if (checked !== now) dispatch({ type: 'setCue', blockId, rep: 1, track: checked });
    });
  };

  const pin = (): void => {
    setTouched(true);
    if (!parsed || startSec === undefined || endError) return;
    const same = cue?.provider === parsed.provider && cue.id === parsed.id;
    // Title, length, tempo, beat grid and song parts belong to the recording: the same link keeps
    // them all, a different id starts without them.
    const known: TrackRef = same
      ? { ...cue }
      : { provider: parsed.provider, id: parsed.id, title: '', startAtSec: 0 };
    delete known.endAtSec;
    const dur = known.durationSec;
    place({
      ...known,
      startAtSec: startSec,
      // An end at or past the recording's end is the same as none.
      ...(endSec !== null && !(dur !== undefined && endSec >= dur) ? { endAtSec: endSec } : {}),
    });
  };
  const playSec = cue ? trackPlaySec(cue) : undefined;
  // The whole run of songs on this block; unknown as soon as one length is.
  const songSec = cue
    ? [cue, ...queue].reduce<number | undefined>((sum, tr) => {
        const sec = trackPlaySec(tr);
        return sum === undefined || sec === undefined ? undefined : sum + sec;
      }, 0)
    : undefined;

  return (
    <div className={styles.group} data-testid="track-field">
      <label className={styles.groupLabel} htmlFor={urlId}>
        {t('editor.inspector.track')}
      </label>
      {cue && (
        <small className={styles.caption} data-testid="track-pinned">
          {cue.title ? `${cue.title} · ` : ''}
          {t('editor.inspector.pinned', {
            provider: providerName(cue.provider),
            time: formatClock(cue.startAtSec),
          })}
        </small>
      )}
      {cue && (
        <small className={styles.caption} data-testid="track-length">
          {playSec !== undefined
            ? cue.durationSec !== undefined && playSec < cue.durationSec
              ? t('editor.inspector.playsOf', {
                  time: formatClock(playSec),
                  full: formatClock(cue.durationSec),
                })
              : t('editor.inspector.plays', { time: formatClock(playSec) })
            : t('editor.inspector.playsUnknown')}
        </small>
      )}
      {blockSec !== undefined && (
        <FitSong
          songSec={songSec}
          blockSec={blockSec}
          onFit={(durationSec) =>
            dispatch({ type: 'updateBlock', id: blockId, patch: { durationSec } })
          }
        />
      )}
      {cue?.notEmbeddable && (
        <small role="alert" className={styles.error} data-testid="track-not-embeddable">
          {t('music.notEmbeddable')}
        </small>
      )}
      <input
        id={urlId}
        ref={input}
        data-testid="track-url"
        className={styles.wide}
        placeholder={t('editor.inspector.trackUrl')}
        value={url}
        aria-invalid={urlError ? true : undefined}
        onChange={(e) => onUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') pin();
        }}
      />
      {urlError && (
        <small role="alert" className={styles.error}>
          {t('editor.inspector.trackError')}
        </small>
      )}
      <div className={styles.row}>
        <label className={styles.inline}>
          <span>{t('editor.inspector.trackStart')}</span>
          <input
            data-testid="track-start"
            value={start}
            aria-invalid={startError ? true : undefined}
            onChange={(e) => onDraft(draftOf({ start: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') pin();
            }}
          />
        </label>
        <label className={styles.inline}>
          <span>{t('editor.inspector.trackEnd')}</span>
          <input
            data-testid="track-end"
            value={end}
            placeholder={t('editor.inspector.trackEndEmpty')}
            aria-invalid={end.trim() !== '' && endError ? true : undefined}
            onChange={(e) => onDraft(draftOf({ end: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') pin();
            }}
          />
        </label>
      </div>
      {startError && (
        <small role="alert" className={styles.error}>
          {t('editor.inspector.trackStartError')}
        </small>
      )}
      {!startError && end.trim() !== '' && endError && (
        <small role="alert" className={styles.error}>
          {t('editor.inspector.trackEndError')}
        </small>
      )}
      <div className={styles.row}>
        <Button onClick={pin}>{t('editor.inspector.trackAdd')}</Button>
        {cue && (
          <Button
            onClick={() => {
              dispatch({ type: 'clearCue', blockId, rep: 1 });
              onDraft(undefined);
            }}
          >
            {t('editor.inspector.trackClear')}
          </Button>
        )}
      </div>
      <BpmField
        rpm={rpm}
        prefer={prefer}
        track={cue}
        onChange={(bpm, source) => {
          const now = getCue();
          if (!now) return;
          // A typed, tapped or cleared value drops the lookup source; a looked-up one sets it.
          const { bpm: _bpm, bpmSource: _source, ...rest } = now;
          void _bpm;
          void _source;
          dispatch({
            type: 'setCue',
            blockId,
            rep: 1,
            track:
              bpm === undefined ? rest : { ...rest, bpm, ...(source ? { bpmSource: source } : {}) },
          });
        }}
      />
      <SuggestedChips
        rpm={rpm}
        prefer={prefer}
        onPick={(lt) => place(toTrackRef(lt, startSec ?? 0))}
      />
      <SpotifySearch
        onPick={(track) => {
          place({ ...track, startAtSec: startSec ?? 0 });
        }}
      />
      {cue && <CueQueue blockId={blockId} queue={queue} dispatch={dispatch} inputRef={nextInput} />}
    </div>
  );
}

/** Tracks that play right after the cue's track: trim, remove, and add one more by link. */
function CueQueue({
  blockId,
  queue,
  dispatch,
  inputRef,
}: {
  blockId: string;
  queue: TrackRef[];
  dispatch: Dispatch<EditorAction>;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useT();
  const urlId = useId();
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  });
  const parsed = parseTrackUrl(url);
  const urlError = touched && url.trim() !== '' && !parsed;
  const set = (next: TrackRef[]): void => {
    queueRef.current = next;
    dispatch({ type: 'setCueQueue', blockId, rep: 1, queue: next });
  };
  const add = (): void => {
    setTouched(true);
    if (!parsed) return;
    const added: TrackRef = {
      provider: parsed.provider,
      id: parsed.id,
      title: '',
      startAtSec: parsed.startAtSec ?? 0,
    };
    set([...queueRef.current, added]);
    setUrl('');
    setTouched(false);
    // Fill in the entry that is still bare: its name and, from Spotify's Web API, its length.
    const fill = (patch: (x: TrackRef) => TrackRef): void => {
      const latest = queueRef.current;
      const at = latest.findIndex(
        (x) => x.provider === added.provider && x.id === added.id && !x.title,
      );
      const found = latest[at];
      if (!found) return;
      const named = patch(found);
      if (named !== found) set(latest.map((x, i) => (i === at ? named : x)));
    };
    if (added.provider === 'spotify') {
      void lookupSpotifyTrack(added.id).then((info) => {
        if (!info) return;
        fill((x) => ({
          ...x,
          title: info.title,
          ...(info.artist ? { artist: info.artist } : {}),
          ...(info.durationSec !== undefined ? { durationSec: info.durationSec } : {}),
        }));
      });
    } else {
      void checkYoutubeEmbeddable(added.id).then((check) =>
        fill((x) => applyYoutubeCheck(x, check)),
      );
    }
  };
  return (
    <div className={styles.group} data-testid="cue-queue">
      <span className={styles.groupLabel}>{t('editor.inspector.queueTitle')}</span>
      {queue.length > 0 && (
        <ol className={styles.queueList}>
          {queue.map((tr, i) => (
            <QueueItem
              key={`${tr.provider}:${tr.id}:${i}:${tr.startAtSec}:${tr.endAtSec ?? ''}`}
              track={tr}
              onTrim={(startAtSec, endAtSec) =>
                dispatch({
                  type: 'trimCueTrack',
                  blockId,
                  rep: 1,
                  index: i + 1,
                  startAtSec,
                  endAtSec,
                })
              }
              onRemove={() => set(queue.filter((_, k) => k !== i))}
            />
          ))}
        </ol>
      )}
      <label className={styles.caption} htmlFor={urlId}>
        {t('editor.inspector.queueAdd')}
      </label>
      <div className={styles.addRow}>
        <input
          id={urlId}
          ref={inputRef}
          data-testid="queue-url"
          className={styles.wide}
          placeholder={t('editor.inspector.trackUrl')}
          value={url}
          aria-invalid={urlError ? true : undefined}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') add();
          }}
        />
        <Button onClick={add} data-testid="queue-add">
          {t('editor.inspector.queueAddButton')}
        </Button>
      </div>
      {urlError && (
        <small role="alert" className={styles.error}>
          {t('editor.inspector.trackError')}
        </small>
      )}
    </div>
  );
}

function QueueItem({
  track,
  onTrim,
  onRemove,
}: {
  track: TrackRef;
  onTrim: (startAtSec: number, endAtSec: number | null) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const [start, setStart] = useState(formatClock(track.startAtSec));
  const [end, setEnd] = useState(
    track.endAtSec !== undefined ? formatClock(trackEndSec(track) ?? track.endAtSec) : '',
  );
  const startSec = parseClock(start);
  const endSec = end.trim() === '' ? null : parseClock(end);
  const bad =
    startSec === undefined || endSec === undefined || (endSec !== null && endSec <= startSec);
  const commit = (): void => {
    if (bad || startSec === undefined || endSec === undefined) return;
    const shownEnd = track.endAtSec !== undefined ? (trackEndSec(track) ?? null) : null;
    if (startSec === track.startAtSec && endSec === shownEnd) return;
    onTrim(startSec, endSec);
  };
  const play = trackPlaySec(track);
  const provider = track.provider === 'spotify' ? 'Spotify' : 'YouTube';
  const name = track.title
    ? track.artist
      ? `${track.artist} – ${track.title}`
      : track.title
    : provider;
  return (
    <li className={styles.queueItem} data-testid="cue-queue-item">
      <span className={styles.queueName}>
        {name}
        <small className={styles.caption}>
          {' · '}
          {play !== undefined
            ? t('editor.inspector.plays', { time: formatClock(play) })
            : t('editor.inspector.playsUnknown')}
        </small>
      </span>
      <span className={styles.queueTrim}>
        <label className={styles.inline}>
          <span>{t('editor.inspector.trackStart')}</span>
          <input
            data-testid="queue-start"
            value={start}
            aria-invalid={startSec === undefined ? true : undefined}
            onChange={(e) => setStart(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
          />
        </label>
        <label className={styles.inline}>
          <span>{t('editor.inspector.trackEnd')}</span>
          <input
            data-testid="queue-end"
            value={end}
            placeholder={t('editor.inspector.trackEndEmpty')}
            aria-invalid={end.trim() !== '' && bad ? true : undefined}
            onChange={(e) => setEnd(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
            }}
          />
        </label>
        <Button aria-label={`${t('editor.inspector.queueRemove')}: ${name}`} onClick={onRemove}>
          <Icon name="close" size={16} />
        </Button>
      </span>
    </li>
  );
}
