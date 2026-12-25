import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { WorldCanvas, type WorldCanvasProps } from './WorldCanvas';
import type { FrameInput, WorldRenderer } from './world';

const log = vi.hoisted(() => ({
  events: [] as string[],
  scales: [] as number[],
  failInit: false,
  failFrame: false,
}));

vi.mock('./worlds', () => {
  const fake = (name: string) => async (): Promise<WorldRenderer> => {
    let q = '';
    const w: WorldRenderer = {
      init: (_canvas, quality) => {
        q = quality;
        log.events.push(`${name}:${quality}`);
        if (quality !== 'cinema') return;
        if (log.failInit) throw new Error('no float targets');
        w.setRenderScale = (s) => void log.scales.push(s);
      },
      update: () => {
        if (q === 'cinema' && log.failFrame) throw new Error('shader failed');
      },
      resize: () => undefined,
      setViewOffsetX: () => undefined,
      speed: 0,
      distance: 0,
      dispose: () => undefined,
    };
    return w;
  };
  return {
    DEFAULT_WORLD: 'neon-tunnel',
    CINEMA_WORLDS: ['desert'],
    WORLDS: { 'neon-tunnel': fake('neon'), desert: fake('desert') },
  };
});

const input = {
  segments: [],
  table: DEFAULT_EFFORT_TABLE,
  state: { workoutElapsedSec: 0, segmentIndex: 0, status: 'running' },
} as unknown as FrameInput;

let pending: ((t: number) => void) | undefined;
function frames(dtMs: number, from: number, until: number): void {
  for (let t = from; t <= until; t += dtMs) {
    const cb = pending;
    pending = undefined;
    act(() => cb?.(t));
  }
}

const lost = vi.fn();
const lowered = vi.fn();
const unavailable = vi.fn();
const show = (props: Partial<WorldCanvasProps>) =>
  render(
    <WorldCanvas
      getFrameInput={() => input}
      quality="high"
      world="desert"
      onCinemaLost={lost}
      onAutoLowered={lowered}
      onUnavailable={unavailable}
      {...props}
    />,
  );
const seen = (events: string[]) => waitFor(() => expect(log.events).toEqual(events));

beforeEach(() => {
  Object.assign(log, { events: [], scales: [], failInit: false, failFrame: false });
  vi.clearAllMocks();
  pending = undefined;
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    pending = cb;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getExtension: () => null,
  } as unknown as RenderingContext);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WorldCanvas Cinematic', () => {
  it('auto: lowers the resolution first, then goes back to the usual quality once', async () => {
    show({ cinema: 'auto' });
    await seen(['desert:cinema']);
    frames(40, 0, 25_000); // 25 fps
    expect(log.scales.at(-1)).toBe(0.5);
    await seen(['desert:cinema', 'desert:high']);
    expect(lost).toHaveBeenCalledTimes(1);
    // the rider's fixed High stays, as without Cinematic
    frames(40, 26_000, 60_000);
    expect(log.events).toHaveLength(2);
    expect(lowered).not.toHaveBeenCalled();
  });

  it('auto with an automatic World quality goes on to Low as it always did', async () => {
    show({ cinema: 'auto', quality: 'auto' });
    await seen(['desert:cinema']);
    frames(40, 0, 25_000);
    await seen(['desert:cinema', 'desert:high']);
    frames(40, 26_000, 40_000);
    await seen(['desert:cinema', 'desert:high', 'desert:low']);
    expect(lowered).toHaveBeenCalledTimes(1);
  });

  it('auto stays at 60 fps', async () => {
    show({ cinema: 'auto' });
    await seen(['desert:cinema']);
    frames(1000 / 60, 0, 20_000);
    expect(log.events).toHaveLength(1);
  });

  it('hold: stays when it is slow', async () => {
    show({ cinema: 'hold' });
    await seen(['desert:cinema']);
    frames(40, 0, 25_000);
    expect(log.events).toHaveLength(1);
    expect(lost).not.toHaveBeenCalled();
  });

  it('that cannot start gives the usual picture at once, never the plain screen', async () => {
    log.failInit = true;
    show({ cinema: 'hold' });
    await seen(['desert:cinema', 'desert:high']);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(unavailable).not.toHaveBeenCalled();
  });

  it('that cannot draw a frame gives the usual picture', async () => {
    log.failFrame = true;
    show({ cinema: 'hold' });
    await seen(['desert:cinema']);
    frames(16, 0, 64);
    await seen(['desert:cinema', 'desert:high']);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it('is ignored by a world without it', async () => {
    show({ cinema: 'hold', world: 'neon-tunnel' });
    await seen(['neon:high']);
  });
});
