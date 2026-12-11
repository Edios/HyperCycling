import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CUE_EVENT_KINDS,
  SECTION_KINDS,
  type CueEventKind,
  type CueSheet,
  type SectionKind,
} from '../../domain/choreography';
import { checkCueSheets, sheetSlug } from '../../domain/cue-check';
import {
  addEvent,
  addSection,
  barSecOf,
  beatSecOf,
  downbeatAt,
  fitTaps,
  newSheet,
  removeEvent,
  removeSection,
  sheetJson,
  snap,
  updateSection,
} from '../../domain/cue-studio';
import { hintQueue, type MusicHint, type QueueItem } from '../../domain/experience';
import { songKey } from '../../domain/slot-plan';
import { builtinCueSheets, builtinExperiences } from '../data/builtin';
import { useCueT } from './cue-studio-strings';
import { loadIframeApi, NOCOOKIE_HOST, type YTPlayer } from '../youtube/loadIframeApi';
import styles from './CueStudio.module.css';

/** The part of the YouTube player Cue Studio drives. */
interface StudioPlayer extends YTPlayer {
  seekTo(sec: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getPlayerState(): number;
}

const PLAYING = 1;
const DRAFT_KEY = 'hc.cueStudio.draft';

interface Choice {
  key: string;
  label: string;
  sheet: () => CueSheet;
}

/** Every song an Experience plays that has YouTube uploads, once (hints, queues, reserves). */
function hintSongs(): QueueItem[] {
  const seen = new Set<string>();
  const out: QueueItem[] = [];
  for (const e of builtinExperiences) {
    for (const h of (e.musicHints ?? []) as MusicHint[]) {
      for (const s of [...hintQueue(h), ...(h.alternatives ?? [])]) {
        const key = songKey(s);
        if (seen.has(key) || !s.youtube?.length) continue;
        seen.add(key);
        out.push(s);
      }
    }
  }
  return out;
}

function allHints(): Record<string, MusicHint[]> {
  return Object.fromEntries(builtinExperiences.map((e) => [e.id, e.musicHints ?? []]));
}

function readDraft(): CueSheet | undefined {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as CueSheet) : undefined;
  } catch {
    return undefined;
  }
}

const fmt = (sec: number): string => {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
};

/**
 * Cue Studio (developer page /dev/cue): makes and fixes cue sheets by ear. Play a song's YouTube
 * upload, tap its beat, mark a bar line, add the parts and moments where they start, hear the
 * grid as a click over the music, read the checks of `npm run cue:check` live, and copy the JSON
 * into src/content/cue-sheets. Nothing is analysed or recorded: only the tapped times are kept.
 */
export function CueStudio() {
  const t = useCueT();
  const songs = useMemo(() => hintSongs(), []);
  const hints = useMemo(() => allHints(), []);
  const choices = useMemo((): Choice[] => {
    const sheetKeys = new Set(builtinCueSheets.map((s) => songKey(s)));
    return [
      ...builtinCueSheets.map((s, i) => ({
        key: `sheet:${i}`,
        label: t('sheetEdit', { name: `${s.artist} – ${s.title}` }),
        sheet: () => s,
      })),
      ...songs
        .filter((s) => !sheetKeys.has(songKey(s)))
        .map((s) => ({
          key: `song:${songKey(s)}`,
          label: t('sheetNew', { name: `${s.artist ?? ''} – ${s.title}` }),
          sheet: () => newSheet(s),
        })),
    ];
  }, [songs, t]);

  const [sheet, setSheet] = useState<CueSheet>(
    () => readDraft() ?? builtinCueSheets[0] ?? newSheet({ title: 'New song' }),
  );
  const [choice, setChoice] = useState('');
  const [recIndex, setRecIndex] = useState(0);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [clickOn, setClickOn] = useState(false);
  const [clickOffsetMs, setClickOffsetMs] = useState(0);
  const [taps, setTaps] = useState<number[]>([]);
  const [partKind, setPartKind] = useState<SectionKind>('chorus');
  const [eventKind, setEventKind] = useState<CueEventKind>('hit');
  const [copied, setCopied] = useState(false);
  const [playerFailed, setPlayerFailed] = useState<string | null>(null);
  const playerRef = useRef<StudioPlayer | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(sheet));
    } catch {
      // a full or blocked storage only loses the draft
    }
  }, [sheet]);

  const rec = sheet.recordings[recIndex] ?? sheet.recordings[0];
  const shift = rec?.shiftSec ?? 0;
  /** Player seconds of this upload -> sheet seconds (the first upload's time base). */
  const toSheet = useCallback((sec: number) => sec - shift, [shift]);
  const toPlayer = useCallback((sec: number) => sec + shift, [shift]);

  // the YouTube player of the chosen upload (visible, at least 200 x 200 px as YouTube asks)
  const recId = rec?.id;
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !recId) return;
    let cancelled = false;
    const target = document.createElement('div');
    host.replaceChildren(target);
    loadIframeApi()
      .then((YT) => {
        if (cancelled) return;
        new YT.Player(target, {
          videoId: recId,
          host: NOCOOKIE_HOST,
          width: 320,
          height: 200,
          playerVars: { playsinline: 1, rel: 0, controls: 1 },
          events: {
            onReady: (e) => {
              if (!cancelled) playerRef.current = e.target as StudioPlayer;
            },
            onStateChange: (e) => setPlaying(e.data === PLAYING),
            onError: (e) => setPlayerFailed(String(e.data ?? '?')),
          },
        });
      })
      .catch(() => setPlayerFailed('api'));
    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        // already gone
      }
      playerRef.current = null;
    };
  }, [recId]);

  // the playhead, a few times a second
  useEffect(() => {
    const timer = setInterval(() => {
      const p = playerRef.current;
      if (p) setNow(toSheet(p.getCurrentTime()));
    }, 100);
    return () => clearInterval(timer);
  }, [toSheet]);

  // the grid as a click over the music, scheduled on the audio clock from the player's time
  useEffect(() => {
    if (!clickOn || !playing) return;
    const ctx = new AudioContext();
    void ctx.resume();
    const beat = beatSecOf(sheet);
    let next = -Infinity;
    const timer = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const at = toSheet(p.getCurrentTime()) + clickOffsetMs / 1000;
      if (next === -Infinity || next < at - 0.5) {
        next = Math.ceil((at - sheet.downbeatSec) / beat);
      }
      while (sheet.downbeatSec + next * beat < at + 0.15) {
        const when = ctx.currentTime + (sheet.downbeatSec + next * beat - at);
        if (when >= ctx.currentTime) {
          const bar = ((next % sheet.beatsPerBar) + sheet.beatsPerBar) % sheet.beatsPerBar === 0;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = bar ? 1760 : 1100;
          gain.gain.setValueAtTime(0.4, when);
          gain.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
          osc.connect(gain).connect(ctx.destination);
          osc.start(when);
          osc.stop(when + 0.05);
        }
        next++;
      }
    }, 25);
    return () => {
      clearInterval(timer);
      void ctx.close();
    };
  }, [clickOn, playing, sheet, toSheet, clickOffsetMs]);

  const time = (): number => {
    const p = playerRef.current;
    return p ? toSheet(p.getCurrentTime()) : now;
  };
  const seek = (sec: number): void => {
    playerRef.current?.seekTo(Math.max(0, toPlayer(sec)), true);
    setNow(sec);
  };

  const fit = fitTaps(taps);
  const tap = (): void => setTaps((xs) => [...xs.slice(-31), time()]);
  const barNow = (): void => setSheet((s) => ({ ...s, downbeatSec: downbeatAt(s, time()) }));
  const nudge = (sec: number): void =>
    setSheet((s) => ({ ...s, downbeatSec: downbeatAt(s, s.downbeatSec + sec) }));
  const addPartHere = (): void => setSheet((s) => addSection(s, snap(s, time(), 'bar'), partKind));
  const addMomentHere = (): void =>
    setSheet((s) => addEvent(s, snap(s, time(), 'beat'), eventKind));

  // keys: T tap, B bar line, S part, E moment, Space play/pause (not while typing in a field)
  const keys = useRef({ tap, barNow, addPartHere, addMomentHere, playing });
  useEffect(() => {
    keys.current = { tap, barNow, addPartHere, addMomentHere, playing };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null;
      if (el && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) return;
      const k = keys.current;
      if (e.code === 'KeyT') k.tap();
      else if (e.code === 'KeyB') k.barNow();
      else if (e.code === 'KeyS') k.addPartHere();
      else if (e.code === 'KeyE') k.addMomentHere();
      else if (e.code === 'Space') {
        e.preventDefault();
        if (k.playing) playerRef.current?.pauseVideo();
        else playerRef.current?.playVideo();
      } else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pick = (key: string): void => {
    setChoice(key);
    const c = choices.find((x) => x.key === key);
    if (!c) return;
    setSheet(c.sheet());
    setRecIndex(0);
    setTaps([]);
    setPlayerFailed(null);
  };

  const json = sheetJson(sheet);
  const fileName = `${sheetSlug(sheet)}.json`;
  const check = checkCueSheets({
    // the edited sheet in place of its saved one, next to the others (anchors look across songs)
    files: [
      ...builtinCueSheets
        .filter((x) => `${sheetSlug(x)}.json` !== fileName)
        .map((x) => ({ name: `${sheetSlug(x)}.json`, raw: x as unknown })),
      { name: fileName, raw: JSON.parse(json) as unknown },
    ],
    hints,
    paths: [],
  });
  const copy = (): void => {
    void navigator.clipboard?.writeText(json).then(() => setCopied(true));
  };
  const download = (): void => {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const length = rec?.durationSec ?? 300;
  const bar = barSecOf(sheet);
  const barLines = useMemo(() => {
    const xs: number[] = [];
    for (let x = sheet.downbeatSec; x < length && xs.length < 2000; x += bar) xs.push(x);
    return xs;
  }, [sheet.downbeatSec, bar, length]);
  const pct = (sec: number): string => `${(Math.max(0, Math.min(length, sec)) / length) * 100}%`;

  return (
    <main className={styles.page} data-testid="cue-studio">
      <header className={styles.head}>
        <h1>{t('title')}</h1>
        <p>{t('intro')}</p>
      </header>

      <section className={styles.row}>
        <label className={styles.field}>
          {t('song')}
          <select data-testid="cue-song" value={choice} onChange={(e) => pick(e.target.value)}>
            <option value="">{`${sheet.artist} – ${sheet.title}`}</option>
            {choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {t('recording')}
          <select
            data-testid="cue-recording"
            value={recIndex}
            onChange={(e) => setRecIndex(Number(e.target.value))}
          >
            {sheet.recordings.map((r, i) => (
              <option key={r.id} value={i}>
                {`${r.id} · ${fmt(r.durationSec)}${r.shiftSec ? ` · ${r.shiftSec} s` : ''}`}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className={styles.player}>
        <div ref={hostRef} className={styles.frame} />
        {playerFailed ? <p role="status">{t('noPlayer', { code: playerFailed })}</p> : null}
        <div className={styles.transport}>
          <span data-testid="cue-time" className={styles.time}>
            {fmt(now)}
          </span>
          <button
            type="button"
            onClick={() =>
              playing ? playerRef.current?.pauseVideo() : playerRef.current?.playVideo()
            }
          >
            {playing ? t('pause') : t('play')}
          </button>
          <button type="button" onClick={() => seek(time() - 5)}>
            {t('back5')}
          </button>
          <button type="button" onClick={() => seek(time() + 5)}>
            {t('fwd5')}
          </button>
          <label className={styles.inline}>
            <input
              type="checkbox"
              data-testid="cue-click"
              checked={clickOn}
              onChange={(e) => setClickOn(e.target.checked)}
            />
            {t('click')}
          </label>
          <label className={styles.inline}>
            {t('clickOffset')}
            <input
              type="number"
              step={5}
              value={clickOffsetMs}
              onChange={(e) => setClickOffsetMs(Number(e.target.value) || 0)}
              className={styles.num}
            />
          </label>
        </div>
      </section>

      <svg
        className={styles.timeline}
        data-testid="cue-timeline"
        role="presentation"
        onClick={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          seek(((e.clientX - box.left) / box.width) * length);
        }}
      >
        {barLines.map((x, i) => (
          <line
            key={x}
            x1={pct(x)}
            x2={pct(x)}
            y1={i % 8 === 0 ? '0%' : '55%'}
            y2="100%"
            className={i % 8 === 0 ? styles.phrase : styles.bar}
          />
        ))}
        {sheet.sections.map((s, i) => {
          const end = sheet.sections[i + 1]?.t ?? length;
          return (
            <g key={`${s.t}-${s.kind}`}>
              <rect
                x={pct(s.t)}
                width={pct(end - s.t)}
                y="8%"
                height="40%"
                className={styles[`kind_${s.kind}`] ?? styles.part}
              />
              <text x={pct(s.t + 1)} y="34%" className={styles.label}>
                {s.id ?? s.kind}
              </text>
            </g>
          );
        })}
        {(sheet.events ?? []).map((e) => (
          <line
            key={`${e.t}-${e.kind}`}
            x1={pct(e.t)}
            x2={pct(e.t)}
            y1="50%"
            y2="100%"
            className={styles.event}
          />
        ))}
        <line x1={pct(now)} x2={pct(now)} y1="0%" y2="100%" className={styles.playhead} />
      </svg>

      <div className={styles.columns}>
        <section className={styles.card}>
          <h2>{t('grid')}</h2>
          <div className={styles.row}>
            <label className={styles.field}>
              {t('bpm')}
              <input
                type="number"
                step={0.01}
                data-testid="cue-bpm"
                value={sheet.bpm}
                onChange={(e) => {
                  const bpm = Number(e.target.value);
                  if (bpm > 0) setSheet((s) => ({ ...s, bpm }));
                }}
                className={styles.num}
              />
            </label>
            <label className={styles.field}>
              {t('beatsPerBar')}
              <select
                value={sheet.beatsPerBar}
                onChange={(e) => setSheet((s) => ({ ...s, beatsPerBar: Number(e.target.value) }))}
              >
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              {t('downbeat')}
              <input
                type="number"
                step={0.001}
                data-testid="cue-downbeat"
                value={sheet.downbeatSec}
                onChange={(e) => {
                  const d = Number(e.target.value);
                  if (d >= 0) setSheet((s) => ({ ...s, downbeatSec: d }));
                }}
                className={styles.num}
              />
            </label>
          </div>
          <div className={styles.row}>
            <button type="button" data-testid="cue-tap" onClick={tap}>
              {t('tap')}
            </button>
            <span data-testid="cue-taps">
              {fit
                ? t('taps', { n: String(taps.length), bpm: fit.bpm.toFixed(2) })
                : t('tapMore', { n: String(taps.length) })}
            </span>
            <button
              type="button"
              disabled={!fit}
              onClick={() => {
                if (!fit) return;
                setSheet((s) => {
                  const next = { ...s, bpm: fit.bpm };
                  return { ...next, downbeatSec: downbeatAt(next, fit.beatSec) };
                });
                setTaps([]);
              }}
            >
              {t('useTaps')}
            </button>
          </div>
          <div className={styles.row}>
            <button type="button" data-testid="cue-bar-now" onClick={barNow}>
              {t('barNow')}
            </button>
            <button type="button" onClick={() => nudge(-0.01)}>
              {t('earlier')}
            </button>
            <button type="button" onClick={() => nudge(0.01)}>
              {t('later')}
            </button>
            <button type="button" onClick={() => nudge(-beatSecOf(sheet))}>
              {t('beatEarlier')}
            </button>
            <button type="button" onClick={() => nudge(beatSecOf(sheet))}>
              {t('beatLater')}
            </button>
          </div>
        </section>

        <section className={styles.card}>
          <h2>{t('parts')}</h2>
          <div className={styles.row}>
            <select value={partKind} onChange={(e) => setPartKind(e.target.value as SectionKind)}>
              {SECTION_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <button type="button" data-testid="cue-add-part" onClick={addPartHere}>
              {t('addPart')}
            </button>
          </div>
          <ol className={styles.list} data-testid="cue-parts">
            {sheet.sections.map((s, i) => (
              <li key={`${s.t}-${s.kind}-${i}`} className={styles.item}>
                <button type="button" className={styles.link} onClick={() => seek(s.t)}>
                  {fmt(s.t)}
                </button>
                <input
                  type="number"
                  step={0.001}
                  value={s.t}
                  aria-label={t('at')}
                  onChange={(e) =>
                    setSheet((x) => updateSection(x, i, { t: Number(e.target.value) || 0 }))
                  }
                  className={styles.num}
                />
                <select
                  value={s.kind}
                  aria-label={t('kind')}
                  onChange={(e) =>
                    setSheet((x) => updateSection(x, i, { kind: e.target.value as SectionKind }))
                  }
                >
                  {SECTION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
                <span className={styles.id}>{s.id ?? ''}</span>
                <select
                  value={s.energy ?? ''}
                  aria-label={t('energy')}
                  onChange={(e) =>
                    setSheet((x) =>
                      updateSection(x, i, {
                        energy: e.target.value === '' ? undefined : Number(e.target.value),
                      }),
                    )
                  }
                >
                  <option value="">{'–'}</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => setSheet((x) => removeSection(x, i))}>
                  {t('remove')}
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.card}>
          <h2>{t('moments')}</h2>
          <div className={styles.row}>
            <select
              value={eventKind}
              onChange={(e) => setEventKind(e.target.value as CueEventKind)}
            >
              {CUE_EVENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <button type="button" data-testid="cue-add-moment" onClick={addMomentHere}>
              {t('addMoment')}
            </button>
          </div>
          <ol className={styles.list} data-testid="cue-moments">
            {(sheet.events ?? []).map((e, i) => (
              <li key={`${e.t}-${e.kind}-${i}`} className={styles.item}>
                <button type="button" className={styles.link} onClick={() => seek(e.t)}>
                  {fmt(e.t)}
                </button>
                <span>{e.kind}</span>
                <span className={styles.id}>{e.id ?? ''}</span>
                <button type="button" onClick={() => setSheet((x) => removeEvent(x, i))}>
                  {t('remove')}
                </button>
              </li>
            ))}
          </ol>
        </section>

        <section className={styles.card}>
          <h2>{t('checks')}</h2>
          <ul className={styles.list} data-testid="cue-checks">
            {check.errors.length + check.warnings.length === 0 ? (
              <li data-testid="cue-checks-ok">{t('ok')}</li>
            ) : null}
            {check.errors.map((m) => (
              <li key={m} className={styles.error}>
                {m}
              </li>
            ))}
            {check.warnings.map((m) => (
              <li key={m} className={styles.warning}>
                {m}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className={styles.card}>
        <h2>{t('export', { file: fileName })}</h2>
        <div className={styles.row}>
          <button type="button" data-testid="cue-copy" onClick={copy}>
            {copied ? t('copied') : t('copy')}
          </button>
          <button type="button" onClick={download}>
            {t('download')}
          </button>
        </div>
        <textarea
          readOnly
          data-testid="cue-json"
          className={styles.json}
          value={json}
          aria-label={t('export', { file: fileName })}
        />
      </section>
    </main>
  );
}
