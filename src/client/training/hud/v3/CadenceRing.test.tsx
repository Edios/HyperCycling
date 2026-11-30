import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../../domain/session-engine';
import { useSessionStore } from '../../session-store';
import { CadenceRing } from './CadenceRing';

function setEngine(patch: Partial<EngineState>): void {
  useSessionStore.setState({
    state: {
      status: 'running',
      segmentIndex: 0,
      workoutElapsedSec: 0,
      segmentElapsedSec: 0,
      segmentRemainingSec: 30,
      ...patch,
    },
  });
}

const run = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'setInterval',
      'clearInterval',
      'performance',
    ],
  });
});

afterEach(() => {
  vi.useRealTimers();
  setEngine({ status: 'idle', segmentRemainingSec: 0 });
});

describe('CadenceRing (review v3)', () => {
  it('shows the target and pulses once per crank turn at that cadence', () => {
    setEngine({ segmentElapsedSec: 0 });
    render(<CadenceRing rpm={90} reducedMotion={false} />);
    run(20);
    const ring = screen.getByTestId('cadence-ring');
    expect(ring).toHaveTextContent('90');
    expect(ring).toHaveAttribute('data-turn', '0');
    expect(screen.getByTestId('cadence-pulse')).toBeInTheDocument();
    // 2 s at 90 rpm: three turns later.
    setEngine({ segmentElapsedSec: 2.01 });
    run(20);
    expect(ring).toHaveAttribute('data-turn', '3');
  });

  it('stands still while paused', () => {
    setEngine({ segmentElapsedSec: 1 });
    render(<CadenceRing rpm={60} reducedMotion={false} />);
    run(20);
    const ring = screen.getByTestId('cadence-ring');
    expect(ring).toHaveAttribute('data-turn', '1');
    setEngine({ status: 'paused', segmentElapsedSec: 5 });
    run(200);
    expect(ring).toHaveAttribute('data-turn', '1');
  });

  it('does not pulse with reduced motion', () => {
    setEngine({ segmentElapsedSec: 3 });
    render(<CadenceRing rpm={90} reducedMotion />);
    run(100);
    expect(screen.getByTestId('cadence-ring')).toHaveAttribute('data-motion', 'off');
    expect(screen.queryByTestId('cadence-pulse')).toBeNull();
  });

  it('takes its phase from a song that fits, its tempo from the cadence', () => {
    // A 90 BPM song with its bar line 0.3 s after the block start: the turns start on that beat.
    setEngine({ segmentElapsedSec: 0.2 });
    const getSong = vi.fn(() => ({ bpm: 90, downbeatSec: 10.3, songSec: 10.2 }));
    render(<CadenceRing rpm={90} reducedMotion={false} getSong={getSong} />);
    run(20);
    // 0.1 s before the beat: still the turn before it, no pulse yet.
    expect(screen.getByTestId('cadence-ring')).toHaveAttribute('data-turn', '-1');
    expect(screen.queryByTestId('cadence-pulse')).toBeNull();
    expect(getSong).toHaveBeenCalled();
  });
});
