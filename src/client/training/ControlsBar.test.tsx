import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ControlsBar, type ControlsBarProps } from './ControlsBar';

function renderBar(over: Partial<ControlsBarProps> = {}) {
  const props: ControlsBarProps = {
    status: 'running',
    muted: false,
    hidden: false,
    hasPlayers: false,
    onPrev: vi.fn(),
    onToggle: vi.fn(),
    onNext: vi.fn(),
    onMute: vi.fn(),
    onFullscreen: vi.fn(),
    onPlayers: vi.fn(),
    onMenu: vi.fn(),
    quickOpen: false,
    onQuick: vi.fn(),
    ...over,
  };
  return render(<ControlsBar {...props} />);
}

describe('ControlsBar: the block axis icon (audit A7)', () => {
  it('names the mode, toggles it and never takes focus', () => {
    const onAxis = vi.fn();
    renderBar({ axisMode: 'fixed', onAxis });
    const button = screen.getByTestId('axis-mode');
    expect(button).toHaveAccessibleName(/Block axis.*Fixed/);
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(fireEvent.mouseDown(button)).toBe(false); // Space keeps pausing the ride
    fireEvent.click(button);
    expect(onAxis).toHaveBeenCalledTimes(1);
  });

  it('shows the following mode as pressed', () => {
    renderBar({ axisMode: 'follow', onAxis: vi.fn() });
    expect(screen.getByTestId('axis-mode')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('axis-mode')).toHaveAccessibleName(/Follow/);
  });

  it('has no axis icon without a handler', () => {
    renderBar();
    expect(screen.queryByTestId('axis-mode')).toBeNull();
  });
});
