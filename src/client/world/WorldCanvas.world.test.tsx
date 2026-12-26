import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { WorldCanvas } from './WorldCanvas';
import { compileDirector } from '../../domain/director';
import type { Segment } from '../../domain/segments';
import type { FrameInput, WorldFrame, WorldRenderer } from './world';

const log = vi.hoisted(() => ({ events: [] as string[], frames: [] as unknown[] }));

vi.mock('./worlds', () => {
  const fakeWorld = (name: string): WorldRenderer => ({
    init: () => void log.events.push(`init:${name}`),
    update: (frame) => void log.frames.push(frame),
    resize: () => undefined,
    setViewOffsetX: () => undefined,
    speed: 0,
    distance: 0,
    dispose: () => void log.events.push(`dispose:${name}`),
  });
  return {
    DEFAULT_WORLD: 'neon-tunnel',
    WORLDS: {
      'neon-tunnel': async () => fakeWorld('neon-tunnel'),
      road: async () => fakeWorld('road'),
    },
  };
});

const input = {
  segments: [],
  table: DEFAULT_EFFORT_TABLE,
  state: { workoutElapsedSec: 0, segmentIndex: 0, status: 'running' },
} as unknown as FrameInput;

beforeEach(() => {
  log.events.length = 0;
  log.frames.length = 0;
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => null,
  } as unknown as RenderingContext);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WorldCanvas with a director script', () => {
  it("tells the world the announced effort in the rider's own zone colour", async () => {
    const callbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => callbacks.push(cb));
    const segments = [
      {
        blockId: 'a',
        startSec: 0,
        durationSec: 40,
        effortStart: 3,
        effortEnd: 3,
        ftpPctStart: 50,
        ftpPctEnd: 50,
      },
      {
        blockId: 'b',
        startSec: 40,
        durationSec: 40,
        effortStart: 8,
        effortEnd: 8,
        ftpPctStart: 105,
        ftpPctEnd: 105,
      },
    ] as Segment[];
    const { plan } = compileDirector(
      {
        format: 'hc-director/1',
        experience: 'x',
        scenes: [
          {
            id: 'one',
            slot: 0,
            look: 'surge',
            bpm: 120,
            speed: [{ at: '1', to: 20 }],
            announce: [{ block: 'b', as: 'gate', leadBars: 8 }],
          },
        ],
      },
      { songs: [{ id: 's', firstBlockId: 'a', lastBlockId: 'b' }] },
      segments,
    );
    const table = DEFAULT_EFFORT_TABLE.map((r) => (r.level === 8 ? { ...r, color: '#123456' } : r));
    const at = (sec: number): FrameInput =>
      ({
        segments,
        table,
        director: plan,
        state: {
          workoutElapsedSec: sec,
          segmentElapsedSec: sec,
          segmentIndex: 0,
          status: 'running',
        },
      }) as unknown as FrameInput;
    let sec = 10;
    render(<WorldCanvas getFrameInput={() => at(sec)} quality="high" world="road" />);
    await waitFor(() => expect(callbacks.length).toBeGreaterThan(0));
    callbacks.shift()?.(16);
    sec = 30;
    callbacks.shift()?.(32);
    const [far, near] = log.frames as WorldFrame[];
    // one object is reused between frames, so only the last state can be read
    expect(far?.director).toBeDefined();
    expect(far?.director).toBe(near?.director);
    expect(near?.director?.announce?.kind).toBe('gate');
    expect(near?.director?.announceColor).toBe('#123456');
  });
});

describe('WorldCanvas world switch', () => {
  it('disposes the first world before initialising the second', async () => {
    const view = render(
      <WorldCanvas getFrameInput={() => input} quality="high" world="neon-tunnel" />,
    );
    await waitFor(() => expect(log.events).toContain('init:neon-tunnel'));
    view.rerender(<WorldCanvas getFrameInput={() => input} quality="high" world="road" />);
    await waitFor(() => expect(log.events).toContain('init:road'));
    expect(log.events).toEqual(['init:neon-tunnel', 'dispose:neon-tunnel', 'init:road']);
    view.unmount();
    expect(log.events.at(-1)).toBe('dispose:road');
  });
});
