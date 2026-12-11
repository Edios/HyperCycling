import { describe, expect, it } from 'vitest';
import type { TrackRef } from '../../domain/workout';
import { createSongClock, SONG_CLOCK_POLL_MS } from './song-clock';

const SONG: TrackRef = {
  provider: 'youtube',
  id: 'aaaaaaaaaaa',
  title: 'Grid',
  startAtSec: 0,
  choreo: { bpm: 120, downbeatSec: 0, beatsPerBar: 4, marks: [{ t: 0, kind: 'intro' }] },
};

describe('song clock', () => {
  it('runs on between reads of the player and reads it every 250 ms', () => {
    let reads = 0;
    let sec = 10;
    const clock = createSongClock(() => {
      reads++;
      return { track: SONG, sec };
    });
    expect(clock(1000)?.songSec).toBe(10);
    expect(clock(1100)?.songSec).toBeCloseTo(10.1);
    expect(reads).toBe(1);
    sec = 10.25;
    expect(clock(1000 + SONG_CLOCK_POLL_MS)?.songSec).toBeCloseTo(10.25);
    expect(reads).toBe(2);
  });

  it('smooths a small step of the player, follows a seek at once', () => {
    let sec = 10;
    const clock = createSongClock(() => ({ track: SONG, sec }));
    clock(0);
    sec = 10.35; // the player says 0.1 s later than the clock ran (10.25)
    expect(clock(250)?.songSec).toBeCloseTo(10.27);
    sec = 60; // a seek
    expect(clock(500)?.songSec).toBe(60);
  });

  it('nothing without a song that has a sheet, or when the player stops answering', () => {
    const plain = { ...SONG };
    delete plain.choreo;
    expect(createSongClock(() => ({ track: plain, sec: 5 }))(0)).toBeUndefined();
    expect(createSongClock(() => null)(0)).toBeUndefined();
    let answer = true;
    const clock = createSongClock(() => (answer ? { track: SONG, sec: 5 } : null));
    expect(clock(0)).toBeDefined();
    answer = false;
    expect(clock(300)).toBeUndefined();
  });
});
