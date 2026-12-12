import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { RhythmState } from '../../../../domain/cadence-coach';
import { RhythmLine } from './RhythmLine';

const state = (over: Partial<RhythmState> = {}): RhythmState => ({
  scoredSec: 60,
  inBandSec: 52,
  pct: 87,
  streakSec: 42,
  bestStreakSec: 130,
  last: 'in',
  ...over,
});

describe('RhythmLine', () => {
  it('shows the share, the current streak and the best streak', () => {
    render(<RhythmLine rhythm={state()} />);
    expect(screen.getByTestId('rhythm-live-pct')).toHaveTextContent('Rhythm 87 %');
    expect(screen.getByTestId('rhythm-live-streak')).toHaveTextContent('streak 0:42');
    expect(screen.getByTestId('rhythm-live-best')).toHaveTextContent('best 2:10');
    expect(screen.getByTestId('rhythm-line')).toHaveAttribute('data-state', 'in');
  });

  it('shows a dash before anything was scored and marks a miss', () => {
    render(<RhythmLine rhythm={state({ pct: null, scoredSec: 0, inBandSec: 0, last: 'out' })} />);
    expect(screen.getByTestId('rhythm-live-pct')).toHaveTextContent('Rhythm —');
    expect(screen.getByTestId('rhythm-line')).toHaveAttribute('data-state', 'out');
  });
});
