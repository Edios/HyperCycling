import { useCallback } from 'react';
import { useLang } from '../i18n';

/**
 * Texts of Cue Studio (/dev/cue), kept out of the app dictionaries so they load with the page only
 * and add nothing to the main bundle. Same {placeholders} as there.
 */
const en = {
  title: 'Cue Studio',
  intro:
    'Play a song, tap its beat, mark a bar line and the parts, hear the grid as a click, then copy the sheet into src/content/cue-sheets. Nothing is analysed or recorded: only the times you tap are kept.',
  song: 'Song',
  sheetEdit: '{name} (sheet)',
  sheetNew: '{name} (new sheet)',
  recording: 'Upload',
  noPlayer: 'The YouTube player could not play this upload (error {code}).',
  play: 'Play',
  pause: 'Pause',
  back5: '−5 s',
  fwd5: '+5 s',
  click: 'Click on the grid',
  clickOffset: 'Click offset (ms)',
  grid: 'Beat grid',
  bpm: 'BPM',
  beatsPerBar: 'Beats per bar',
  downbeat: 'First bar line (s)',
  tap: 'Tap the beat (T)',
  taps: '{n} taps: {bpm} BPM',
  tapMore: '{n} taps (8 or more)',
  useTaps: 'Use the tapped tempo',
  barNow: 'Bar line now (B)',
  earlier: '−10 ms',
  later: '+10 ms',
  beatEarlier: '−1 beat',
  beatLater: '+1 beat',
  parts: 'Parts',
  addPart: 'Add a part on this bar (S)',
  moments: 'Moments',
  addMoment: 'Add a moment on this beat (E)',
  at: 'Start (s)',
  kind: 'Kind',
  energy: 'Energy',
  remove: 'Remove',
  checks: 'Checks (cue:check)',
  ok: 'No problems.',
  export: 'Sheet {file}',
  copy: 'Copy JSON',
  copied: 'Copied',
  download: 'Download',
};

export type CueStudioKey = keyof typeof en;

const pl: Record<CueStudioKey, string> = {
  title: 'Cue Studio',
  intro:
    'Włącz utwór, wystukaj beat, zaznacz kreskę taktową i części, posłuchaj siatki jako kliku, potem skopiuj arkusz do src/content/cue-sheets. Nic nie jest analizowane ani nagrywane: zostają tylko wystukane czasy.',
  song: 'Utwór',
  sheetEdit: '{name} (arkusz)',
  sheetNew: '{name} (nowy arkusz)',
  recording: 'Nagranie',
  noPlayer: 'Odtwarzacz YouTube nie odtworzy tego nagrania (błąd {code}).',
  play: 'Odtwórz',
  pause: 'Pauza',
  back5: '−5 s',
  fwd5: '+5 s',
  click: 'Klik na siatce',
  clickOffset: 'Przesunięcie kliku (ms)',
  grid: 'Siatka beatu',
  bpm: 'BPM',
  beatsPerBar: 'Beatów w takcie',
  downbeat: 'Pierwsza kreska taktowa (s)',
  tap: 'Wystukaj beat (T)',
  taps: '{n} stuknięć: {bpm} BPM',
  tapMore: '{n} stuknięć (potrzeba 8 lub więcej)',
  useTaps: 'Użyj wystukanego tempa',
  barNow: 'Kreska taktowa teraz (B)',
  earlier: '−10 ms',
  later: '+10 ms',
  beatEarlier: '−1 beat',
  beatLater: '+1 beat',
  parts: 'Części',
  addPart: 'Dodaj część na tym takcie (S)',
  moments: 'Momenty',
  addMoment: 'Dodaj moment na tym beacie (E)',
  at: 'Początek (s)',
  kind: 'Rodzaj',
  energy: 'Energia',
  remove: 'Usuń',
  checks: 'Kontrole (cue:check)',
  ok: 'Brak problemów.',
  export: 'Arkusz {file}',
  copy: 'Kopiuj JSON',
  copied: 'Skopiowano',
  download: 'Pobierz',
};

/** Both dictionaries, for the placeholder test. */
export const CUE_STUDIO_DICTS = { en, pl } as const;

export function useCueT(): (key: CueStudioKey, params?: Record<string, string>) => string {
  const [lang] = useLang();
  return useCallback(
    (key, params) => {
      const text = (lang === 'pl' ? CUE_STUDIO_DICTS.pl : CUE_STUDIO_DICTS.en)[key];
      return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => params[name] ?? m) : text;
    },
    [lang],
  );
}
