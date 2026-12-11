import { describe, expect, it } from 'vitest';
import { beatPulse, musicClockAt, pulseBeats } from './music-clock';
import type { TrackChoreo } from './workout';

// 120 BPM: a beat every 0.5 s, a bar every 2 s, the first bar line at 1 s.
const C: TrackChoreo = {
  bpm: 120,
  downbeatSec: 1,
  beatsPerBar: 4,
  marks: [
    { t: 0, kind: 'intro' },
    { t: 9, kind: 'drop' },
  ],
};

describe('music clock', () => {
  it('counts beats and bars from the first bar line, with the phase inside the beat', () => {
    expect(musicClockAt(C, 1)).toMatchObject({
      beat: 0,
      beatPhase: 0,
      bar: 0,
      beatInBar: 0,
      section: 'intro',
      sectionIndex: 0,
      sectionSec: 1,
    });
    const c = musicClockAt(C, 3.75);
    expect(c).toMatchObject({ beat: 5, bar: 1, beatInBar: 1 });
    expect(c.beatPhase).toBeCloseTo(0.5);
    // Before the first bar line the counts are negative, the beat in bar still 0..3.
    expect(musicClockAt(C, 0.25)).toMatchObject({ beat: -2, bar: -1, beatInBar: 2 });
  });

  it('knows the part of the song and how long it has played', () => {
    const c = musicClockAt(C, 10.5);
    expect(c).toMatchObject({ section: 'drop', sectionIndex: 1, sectionSec: 1.5, sectionNth: 1 });
    const again = musicClockAt(
      { ...C, marks: [...C.marks, { t: 12, kind: 'break' }, { t: 14, kind: 'drop' }] },
      15,
    );
    expect(again).toMatchObject({ section: 'drop', sectionIndex: 3, sectionNth: 2 });
    const none = musicClockAt({ ...C, marks: [{ t: 5, kind: 'verse' }] }, 2);
    expect(none.section).toBeUndefined();
    expect(none.sectionIndex).toBe(-1);
    expect(none.sectionNth).toBe(0);
  });

  it('a pulse spans 1, 2 or 4 beats so it never runs faster than 1.5 Hz', () => {
    expect(pulseBeats(85)).toBe(1); // 1.42 Hz
    expect(pulseBeats(91)).toBe(2); // 1.52 Hz is too fast for every beat
    expect(pulseBeats(128)).toBe(2); // 1.07 Hz
    expect(pulseBeats(174)).toBe(2); // 1.45 Hz
    expect(pulseBeats(200)).toBe(4); // 0.83 Hz
    expect(pulseBeats(200, 3)).toBe(3);
  });

  it('the pulse peaks exactly on its beat (from the bar line) and is lowest between', () => {
    // 120 BPM: a pulse every 2 beats, on beats 0 and 2 of the bar.
    expect(beatPulse(musicClockAt(C, 1))).toBeCloseTo(1);
    expect(beatPulse(musicClockAt(C, 2))).toBeCloseTo(1);
    expect(beatPulse(musicClockAt(C, 1.5))).toBeCloseTo(0);
    expect(beatPulse(musicClockAt(C, 1.25))).toBeCloseTo(0.5);
    // Never above 1 or below 0 anywhere in the song.
    for (let t = 0; t < 20; t += 0.037) {
      const v = beatPulse(musicClockAt(C, t));
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
