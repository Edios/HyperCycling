import { describe, expect, it } from 'vitest';
import { alignRows, alignSummary, formatAlignReport, type AlignInput } from './music-align';
import type { Segment } from './segments';
import type { TrackRef } from './workout';

function seg(
  i: number,
  startSec: number,
  durationSec: number,
  extra: Partial<Segment> = {},
): Segment {
  return {
    index: i,
    startSec,
    durationSec,
    kind: 'steady',
    ftpPctStart: 60,
    ftpPctEnd: 60,
    effortStart: 5,
    effortEnd: 5,
    rpm: 120,
    position: 'seated',
    blockId: `b${i}`,
    rep: 1,
    reps: 1,
    ...extra,
  };
}

// 120 BPM: a beat every 0.5 s, a bar every 2 s, the first bar line at 0.5 s.
const GRID: TrackRef = {
  provider: 'youtube',
  id: 'aaaaaaaaaaa',
  title: 'Grid',
  artist: 'Band',
  durationSec: 100,
  startAtSec: 0,
  bpm: 120,
  choreo: {
    bpm: 120,
    downbeatSec: 0.5,
    beatsPerBar: 4,
    marks: [
      { t: 0, kind: 'intro' },
      { t: 10.5, kind: 'chorus' },
    ],
  },
};

function input(track: TrackRef, durations: number[], extras: Partial<Segment>[] = []): AlignInput {
  let t = 0;
  const segments = durations.map((d, i) => {
    const s = seg(i, t, d, extras[i]);
    t += d;
    return s;
  });
  return { segments, cues: [{ blockId: 'b0', rep: 1, track }], fallback: [] };
}

describe('music alignment report', () => {
  it('measures each block change against the beat, the bar line and the nearest chorus', () => {
    const inp = input(
      GRID,
      [10, 10.2, 10],
      [{}, { position: 'standing' }, { position: 'seated', rpm: 70 }],
    );
    const [stand, sit] = alignRows(inp);
    expect(stand).toMatchObject({
      atSec: 10,
      move: 'stand',
      song: 'Band - Grid',
      songSec: 10,
      grid: true,
      offBeatSec: 0,
      offBarSec: -0.5,
      beatInBar: 3,
      peak: { kind: 'chorus', deltaSec: 0.5 },
      cadence: 'on-beat',
      blockBars: 5.1,
      verdict: 'beat',
    });
    // 20.2 s: 0.2 s after a beat, so it is off the beat; 70 RPM does not go with 120 BPM.
    expect(sit).toMatchObject({ move: 'sit', offBeatSec: 0.2, verdict: 'off', cadence: 'off' });
    const s = alignSummary(inp, [stand!, sit!]);
    expect(s).toMatchObject({
      moves: 2,
      movesWithGrid: 2,
      onBar: 0,
      onBeat: 1,
      off: 1,
      noGrid: 0,
      movesOnPeak: 1,
      gridShare: 1,
    });
  });

  it('a change on the bar line is on the bar; a song without a sheet cannot be checked', () => {
    const onBar = alignRows(input(GRID, [10.5, 10], [{}, { position: 'standing' }]));
    expect(onBar[0]).toMatchObject({ offBarSec: 0, verdict: 'bar' });
    const { choreo: _drop, ...plain } = GRID;
    void _drop;
    const noSheet = alignRows(input(plain, [10, 10], [{}, { position: 'standing' }]));
    expect(noSheet[0]).toMatchObject({ grid: false, verdict: 'no-grid', bpm: 120 });
    expect(noSheet[0]?.offBeatSec).toBeUndefined();
  });

  it('a block after the music ends is silence', () => {
    const short = { ...GRID, durationSec: 5 };
    const rows = alignRows(input(short, [10, 10], [{}, { position: 'standing' }]));
    expect(rows[0]).toMatchObject({ verdict: 'silence', grid: false });
  });

  it('the Markdown lists the moves that drift and every change', () => {
    const inp = input(GRID, [10, 10.2, 10], [{}, { position: 'standing' }, {}]);
    const rows = alignRows(inp);
    const md = formatAlignReport('Test ride', rows, alignSummary(inp, rows));
    expect(md).toContain('## Test ride');
    expect(md).toContain('| Moves with a beat grid | 2 of 2 |');
    expect(md).toMatch(/\| 0:20 \| b2 \| sit \| Band - Grid \| \+0\.20 \|/);
    expect(md).toContain('OFF the beat');
  });
});
