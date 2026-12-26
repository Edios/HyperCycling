import { useCallback } from 'react';
import { useLang } from '../i18n';

/**
 * Texts of the developer previews (/dev, /dev/world), kept out of the app dictionaries so they
 * load with these pages only and add nothing to the main bundle. Same {placeholders} as there.
 */
const en = {
  'index.hud': 'New ride screen (Duet)',
  'index.hudHow':
    'Effort and cadence in one tile. So far it draws Classic on a wide screen and on a phone, either way round; the other layouts stay as they are. Off by default; it only changes this device. The links show it with sample data, without a ride (add state=soon, cue, pause or lost, and riders=2 to 16).',
  'index.hudToggle': 'New ride screen on in my rides on this device',
  'index.hudKnob': 'Spinning bike',
  'index.hudPower': 'Bike with a power meter',
  'index.hudGroup': 'Group of 5',
  'index.hudTrainer': 'Smart trainer',
  'index.desert': 'Desert Experience (being made)',
  'index.desertHow':
    'Pustynia 30 and 52 minutes: the workouts and songs are in; the desert world is still to come. Off by default; it only changes this device.',
  'index.desertToggle': 'Show Desert in Experiences and in the workout list',
  'index.desertCompare': 'Compare Light and Cinematic side by side',
  'index.desertCinema': 'Cinematic only',
  'index.desertLight': 'Light only',
  'compare.light': 'Light',
  'compare.cinema': 'Cinematic',
  'compare.split': 'Divider between Light and Cinematic',
  'preview.roadVariant': 'look:',
  'preview.roadVariantAuto': "the chapter's own",
  'preview.camera': 'Camera rig:',
  'preview.cameraAuto': "the chapter's own",
  'preview.cameraNone': 'none',
  'preview.postfx': 'Screen effects (glow, light shafts, closing edges)',
  'preview.fxBloom': 'glow (bloom)',
  'preview.fxRays': 'light shafts',
  'preview.fxVignette': 'vignette',
  'preview.road': 'Living road (moves with the music and the effort)',
  'preview.roadWidth': 'width',
  'preview.roadColour': 'colour',
  'preview.roadBars': 'light bars',
  'preview.roadPart': 'part:',
  'preview.roadPartAuto': 'from the song or the effort',
  'preview.kit': 'Scene Kit: moments and chapter transitions',
  'preview.tryMoment': 'Try a moment now:',
  'preview.tryTransition': 'Try a transition (next chapter):',
  'index.kit': 'Scene Kit in rides',
  'index.kitHow':
    'Experimental: the living road (its width, colour and light bars follow the music and the effort), the Experience moments (the scene lights up on the drop, the camera rises, the pace calms at the end) and chapter transitions (a dip to night, a rise over the new world). Neon Grid 30 has a few. Off by default; it only changes this device. Turn it off here, or open a ride with ?sceneKit=0.',
  'index.kitToggle': 'Scene Kit on in my rides on this device',
  'preview.hide': 'Hide the panel',
  'preview.show': 'Show the panel',
  'preview.experience': 'Experience',
  'preview.noExperience': 'None (demo workout, Neon tunnel)',
  'preview.chapter': 'Chapter (look)',
  'preview.noMusic': "No music clock (the look's own pulse)",
  'index.badge': 'DEV',
  'index.title': 'Previews',
  'index.note':
    'Developer previews of the World and Experience work. They never touch your rides, profile or settings, and nothing here is in the menu.',
  'index.world': 'World preview',
  'index.worldHow':
    'Pick an Experience and one of its chapters (looks) in the panel. Pick a song to drive the music clock: the Scenes pulse then lands on its beat. "No music clock" shows the pulse as in a ride today. "Start the click" plays a metronome and measures how far the pulse peak lands from it.',
  'index.worldMusic': 'Open it with Pjanoo and the music clock',
  'index.worldParams':
    'Address options: exp=neon-grid-45, t=seconds into the ride, music=0..4 or a title, at=song second, world=scenes|road|neon-tunnel, quality=low|high|cinema (cinema: Desert and Neon Grid), compare=1 (the same: Light and Cinematic), rate=2 (faster time).',
  'index.clock': 'Music clock in rides',
  'index.clockHow':
    'Experimental: in a ride with a song that has a cue sheet (Neon Grid 30), the Scenes world breathes on the song’s beat. Off by default; it only changes this device.',
  'index.clockToggle': 'Music clock on in my rides on this device',
  'index.cue': 'Cue Studio',
  'index.cueHow':
    'Make and fix cue sheets by ear: play a song, tap its beat, mark the bar line, the parts and the moments, hear the grid as a click, then copy the JSON. Only the tapped times are kept; nothing is analysed.',
  'musicClock.song': 'Song',
  'musicClock.startClick': 'Start the click',
  'musicClock.stopClick': 'Stop the click',
  'musicClock.position': 'Bar {bar} · beat {beat} · {section}',
  'musicClock.noSection': 'before the first part',
  'musicClock.measuring': 'Measuring the pulse against the click…',
  'musicClock.hit':
    'Pulse peak vs click: mean {mean} ms, max {max} ms, one frame {frame} ms ({n} pulses)',
};

type DevKey = keyof typeof en;

const pl: Record<DevKey, string> = {
  'index.hud': 'Nowy ekran jazdy (Duet)',
  'index.hudHow':
    'Wysiłek i kadencja w jednym kafelku. Na razie rysuje układ Klasyczny na szerokim ekranie i na telefonie, w pionie i w poziomie; pozostałe układy zostają bez zmian. Domyślnie wyłączony; zmienia tylko to urządzenie. Linki pokazują go na przykładowych danych, bez jazdy (dopisz state=soon, cue, pause albo lost oraz riders=2 do 16).',
  'index.hudToggle': 'Nowy ekran jazdy w moich jazdach na tym urządzeniu',
  'index.hudKnob': 'Rower spinningowy',
  'index.hudPower': 'Rower z pomiarem mocy',
  'index.hudGroup': 'Grupa 5 osób',
  'index.hudTrainer': 'Trenażer',
  'index.desert': 'Experience Pustynia (w budowie)',
  'index.desertHow':
    'Pustynia 30 i 52 minuty: treningi i utwory już są, pustynny świat dopiero powstanie. Domyślnie ukryta; zmienia tylko to urządzenie.',
  'index.desertToggle': 'Pokaż Pustynię w Experience i na liście treningów',
  'index.desertCompare': 'Porównaj Lekką i Kinową obok siebie',
  'index.desertCinema': 'Tylko Kinowa',
  'index.desertLight': 'Tylko Lekka',
  'compare.light': 'Lekka',
  'compare.cinema': 'Kinowa',
  'compare.split': 'Podział między Lekką i Kinową',
  'preview.roadVariant': 'wygląd:',
  'preview.roadVariantAuto': 'własny rozdziału',
  'preview.camera': 'Rig kamery:',
  'preview.cameraAuto': 'własny rozdziału',
  'preview.cameraNone': 'brak',
  'preview.postfx': 'Efekty ekranu (poświata, promienie światła, zamykające się brzegi)',
  'preview.fxBloom': 'poświata (bloom)',
  'preview.fxRays': 'promienie światła',
  'preview.fxVignette': 'winieta',
  'preview.road': 'Żywa droga (rusza się z muzyką i wysiłkiem)',
  'preview.roadWidth': 'szerokość',
  'preview.roadColour': 'kolor',
  'preview.roadBars': 'pasy świetlne',
  'preview.roadPart': 'część:',
  'preview.roadPartAuto': 'z utworu albo z wysiłku',
  'preview.kit': 'Scene Kit: momenty i przejścia między rozdziałami',
  'preview.tryMoment': 'Wypróbuj moment teraz:',
  'preview.tryTransition': 'Wypróbuj przejście (następny rozdział):',
  'index.kit': 'Scene Kit w jeździe',
  'index.kitHow':
    'Eksperyment: żywa droga (szerokość, kolor i pasy świetlne idą za muzyką i wysiłkiem), momenty Experience (scena rozbłyska na dropie, kamera unosi się, tempo zwalnia na koniec) i przejścia między rozdziałami (zanurzenie w noc, wzlot nad nowy świat). Neon Grid 30 ma kilka. Domyślnie wyłączony; zmienia tylko to urządzenie. Wyłączysz go tu albo otwierając jazdę z ?sceneKit=0.',
  'index.kitToggle': 'Scene Kit w moich jazdach na tym urządzeniu',
  'preview.hide': 'Schowaj panel',
  'preview.show': 'Pokaż panel',
  'preview.experience': 'Experience',
  'preview.noExperience': 'Brak (trening demo, Neonowy tunel)',
  'preview.chapter': 'Rozdział (wygląd)',
  'preview.noMusic': 'Bez zegara muzyki (własny puls wyglądu)',
  'index.badge': 'DEV',
  'index.title': 'Podglądy',
  'index.note':
    'Deweloperskie podglądy prac nad World i Experience. Nie zmieniają Twoich jazd, profilu ani ustawień, a w menu ich nie ma.',
  'index.world': 'Podgląd świata',
  'index.worldHow':
    'Wybierz w panelu Experience i jeden z jego rozdziałów (wyglądów). Wybierz utwór, żeby sterował zegarem muzyki: puls Scenes wypada wtedy na jego beat. „Bez zegara muzyki” pokazuje puls tak jak dziś w jeździe. „Włącz klik” gra metronom i mierzy, jak daleko od niego wypada szczyt pulsu.',
  'index.worldMusic': 'Otwórz z Pjanoo i zegarem muzyki',
  'index.worldParams':
    'Opcje w adresie: exp=neon-grid-45, t=sekunda jazdy, music=0..4 albo tytuł, at=sekunda utworu, world=scenes|road|neon-tunnel, quality=low|high|cinema (cinema: Pustynia i Neon Grid), compare=1 (tak samo: Lekka i Kinowa), rate=2 (szybszy czas).',
  'index.clock': 'Zegar muzyki w jeździe',
  'index.clockHow':
    'Eksperyment: w jeździe z utworem, który ma arkusz cue (Neon Grid 30), świat Scenes oddycha w rytm beatu utworu. Domyślnie wyłączony; zmienia tylko to urządzenie.',
  'index.clockToggle': 'Zegar muzyki w moich jazdach na tym urządzeniu',
  'index.cue': 'Cue Studio',
  'index.cueHow':
    'Twórz i poprawiaj arkusze cue ze słuchu: włącz utwór, wystukaj beat, zaznacz kreskę taktową, części i momenty, posłuchaj siatki jako kliku, potem skopiuj JSON. Zostają tylko wystukane czasy; nic nie jest analizowane.',
  'musicClock.song': 'Utwór',
  'musicClock.startClick': 'Włącz klik',
  'musicClock.stopClick': 'Wyłącz klik',
  'musicClock.position': 'Takt {bar} · beat {beat} · {section}',
  'musicClock.noSection': 'przed pierwszą częścią',
  'musicClock.measuring': 'Mierzę puls względem kliku…',
  'musicClock.hit':
    'Szczyt pulsu a klik: średnio {mean} ms, maks. {max} ms, jedna klatka {frame} ms ({n} pulsów)',
};

/** Both dictionaries, for the placeholder test. */
export const DEV_DICTS = { en, pl } as const;
const DICTS = DEV_DICTS;

export function useDevT(): (key: DevKey, params?: Record<string, string>) => string {
  const [lang] = useLang();
  return useCallback(
    (key, params) => {
      const text = (lang === 'pl' ? DICTS.pl : DICTS.en)[key];
      return params ? text.replace(/\{(\w+)\}/g, (m, name: string) => params[name] ?? m) : text;
    },
    [lang],
  );
}
