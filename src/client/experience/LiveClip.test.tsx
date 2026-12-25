import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { builtinExperiences, builtinWorkouts } from '../data/builtin';
import { clipFeed, type Shot } from './clip-feed';
import { reportSlowClips } from './clip-policy';
import { LiveClip } from './LiveClip';

const world = vi.hoisted(() => ({
  init: vi.fn(),
  update: vi.fn(),
  resize: vi.fn(),
  setViewOffsetX: vi.fn(),
  prepare: vi.fn(() => Promise.resolve()),
  dispose: vi.fn(),
  speed: 10,
  distance: 0,
}));
vi.mock('../world/worlds', () => ({ WORLDS: { scenes: () => Promise.resolve(world) } }));
vi.mock('./gpu', () => ({ softwareDrawing: () => false }));
vi.mock('./clip-policy', () => ({ reportSlowClips: vi.fn() }));

const e = builtinExperiences.find((x) => x.id === 'neon-grid-30')!;
const feed = clipFeed(
  e,
  builtinWorkouts.find((w) => w.id === e.workoutRef.id)!,
  DEFAULT_EFFORT_TABLE,
)!;
const shots: Shot[] = [
  { look: 'grid-wake', fromSec: 10, lengthSec: 1 },
  { look: 'overdrive', fromSec: 1300, lengthSec: 1 },
];
const clip = (): HTMLElement => screen.getByTestId('experience-clip');
const run = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });

describe('LiveClip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    world.init.mockReset();
    world.update.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('loads nothing before its delay, then plays the shots one after another', async () => {
    const onLook = vi.fn();
    render(<LiveClip feed={feed} shots={shots} onLook={onLook} delayMs={500} />);
    await run(400);
    expect(world.init).not.toHaveBeenCalled();
    expect(clip().dataset.shown).toBe('false');
    await run(500);
    expect(world.prepare).toHaveBeenCalled();
    expect(clip().dataset.shown).toBe('true');
    await run(1600);
    expect(onLook.mock.calls.map((c) => c[0] as string).slice(0, 2)).toEqual([
      'grid-wake',
      'overdrive',
    ]);
    const secs = world.update.mock.calls.map((c) => (c[0] as { workoutSec: number }).workoutSec);
    expect(Math.max(...secs)).toBeGreaterThan(1299);
  });

  it('frees the graphics card when it goes away, also before it started', async () => {
    const first = render(<LiveClip feed={feed} shots={shots} delayMs={500} />);
    first.unmount();
    await run(2000);
    expect(world.init).not.toHaveBeenCalled();
    const second = render(<LiveClip feed={feed} shots={shots} delayMs={0} />);
    await run(300);
    second.unmount();
    expect(world.dispose).toHaveBeenCalledTimes(1);
  });

  it('a world that cannot draw leaves the still picture and is not tried again', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    world.init.mockImplementation(() => {
      throw new Error('no WebGL');
    });
    render(<LiveClip feed={feed} shots={shots} delayMs={0} />);
    await run(300);
    expect(clip().dataset.shown).toBe('false');
    expect(reportSlowClips).toHaveBeenCalled();
    warn.mockRestore();
  });
});
