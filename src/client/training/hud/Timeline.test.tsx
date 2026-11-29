import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { EffortLevel } from '../../../domain/effort';
import type { Segment } from '../../../domain/segments';
import { ghostPolylines } from './axis';
import { Timeline } from './Timeline';

function seg(
  index: number,
  startSec: number,
  durationSec: number,
  effort: EffortLevel = 4,
): Segment {
  return {
    index,
    startSec,
    durationSec,
    kind: 'steady',
    ftpPctStart: 70,
    ftpPctEnd: 70,
    effortStart: effort,
    effortEnd: effort,
    blockId: `b${index}`,
    rep: 1,
    reps: 1,
  };
}

// 30 minutes in six 5-minute blocks.
const segments = Array.from({ length: 6 }, (_, i) => seg(i, i * 300, 300, (3 + i) as EffortLevel));

describe('Timeline axis modes (R9)', () => {
  it('fixed (default) keeps the whole ride and the production look', () => {
    render(<Timeline segments={segments} elapsedSec={600} />);
    const axis = screen.getByTestId('timeline');
    expect(axis).toHaveAttribute('data-mode', 'fixed');
    expect(axis).not.toHaveAttribute('data-window');
    expect(screen.getByTestId('timeline-bars').getAttribute('style') ?? '').not.toContain(
      'translate',
    );
  });

  it('follow shows one minute back and three ahead: a wider strip moved under the axis', () => {
    render(<Timeline segments={segments} elapsedSec={600} mode="follow" />);
    const axis = screen.getByTestId('timeline');
    expect(axis).toHaveAttribute('data-window', '540-780');
    const strip = screen.getByTestId('timeline-bars');
    expect(strip.style.width).toBe('750%'); // 1800 s over 240 s
    expect(strip.style.transform).toBe('translateX(-30%)'); // 540 of 1800
    // The playhead stays one minute from the left edge: a quarter of the window.
    const cursor = axis.querySelector<HTMLElement>('[data-cursor]')!;
    expect(cursor.style.left).toBe('25%');
  });

  it('follow keeps the end of the ride in view near the finish', () => {
    render(<Timeline segments={segments} elapsedSec={1790} mode="follow" />);
    expect(screen.getByTestId('timeline')).toHaveAttribute('data-window', '1560-1800');
  });

  it('a ride shorter than the window is shown whole, also when following', () => {
    const short = [seg(0, 0, 60), seg(1, 60, 60)];
    render(<Timeline segments={short} elapsedSec={30} mode="follow" />);
    expect(screen.getByTestId('timeline')).not.toHaveAttribute('data-window');
  });

  it('the caption switch names the mode and toggles it, without taking focus', () => {
    const onToggle = vi.fn();
    render(<Timeline segments={segments} elapsedSec={0} mode="follow" onToggleMode={onToggle} />);
    const button = screen.getByTestId('axis-mode');
    expect(button).toHaveTextContent('Follow');
    expect(button).toHaveAccessibleName(/Block axis.*Follow/);
    const down = fireEvent.mouseDown(button);
    expect(down).toBe(false); // default prevented: no focus, Space keeps pausing the ride
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('no switch without a handler (the editor and Focus)', () => {
    render(<Timeline segments={segments} elapsedSec={0} />);
    expect(screen.queryByTestId('axis-mode')).toBeNull();
  });
});

describe('ghost line (R9)', () => {
  it('draws the ridden power over the bars in the window', () => {
    const ghost = [
      { t: 0, level: 3 },
      { t: 2, level: 3.5 },
      { t: 4, level: 4 },
    ];
    render(<Timeline segments={segments} elapsedSec={4} mode="fixed" ghost={ghost} />);
    const svg = screen.getByTestId('ghost-line');
    expect(svg.getAttribute('viewBox')).toBe('0 0 1800 100');
    expect(svg.querySelectorAll('polyline')).toHaveLength(2); // the halo and the line
    expect(svg.querySelector('polyline')?.getAttribute('points')).toBe(
      '0.0,70.0 2.0,65.0 4.0,60.0',
    );
  });

  it('follows the window when the axis follows', () => {
    const ghost = [
      { t: 590, level: 5 },
      { t: 600, level: 5 },
    ];
    render(<Timeline segments={segments} elapsedSec={600} mode="follow" ghost={ghost} />);
    expect(screen.getByTestId('ghost-line').getAttribute('viewBox')).toBe('540 0 240 100');
  });

  it('nothing to draw without at least two points', () => {
    render(<Timeline segments={segments} elapsedSec={0} ghost={[{ t: 0, level: 3 }]} />);
    expect(screen.queryByTestId('ghost-line')).toBeNull();
  });

  it('a gap splits the line into pieces; the top is capped a little above level 10', () => {
    expect(
      ghostPolylines([
        { t: 0, level: 2 },
        { t: 2, level: 12 },
        { t: 4, level: null },
        { t: 6, level: 5 },
        { t: 8, level: 5 },
      ]),
    ).toEqual(['0.0,80.0 2.0,-5.0', '6.0,50.0 8.0,50.0']);
  });
});
