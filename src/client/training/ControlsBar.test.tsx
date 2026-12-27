import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../i18n';
import { ControlsBar, type ControlsBarProps } from './ControlsBar';

afterEach(() => setLang('en'));

function renderBar(over: Partial<ControlsBarProps> = {}) {
  const props: ControlsBarProps = {
    status: 'running',
    muted: false,
    hidden: false,
    sheet: null,
    onPrev: vi.fn(),
    onToggle: vi.fn(),
    onNext: vi.fn(),
    onSheet: vi.fn(),
    onEnd: vi.fn(),
    ...over,
  };
  render(<ControlsBar {...props} />);
  return props;
}

describe('ControlsBar', () => {
  it('has the ride, the three sheets and the end, each with its name on it', () => {
    renderBar();
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Prev',
      'Pause',
      'Next',
      'Sound',
      'Screen',
      'Devices',
      'End',
    ]);
  });

  it.each(['en', 'pl'] as const)('the name a screen reader says holds the caption (%s)', (lang) => {
    setLang(lang);
    renderBar();
    for (const b of screen.getAllByRole('button'))
      expect(b.getAttribute('aria-label')).toContain(b.textContent);
  });

  it('opens a sheet and says which one is open', () => {
    const { onSheet } = renderBar({ sheet: 'screen' });
    expect(screen.getByRole('button', { name: 'Screen' })).toHaveAttribute('aria-expanded', 'true');
    const sound = screen.getByRole('button', { name: 'Sound' });
    expect(sound).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(sound);
    expect(onSheet).toHaveBeenCalledWith('sound');
  });

  it('a muted ride shows on the Sound button', () => {
    renderBar({ muted: true });
    expect(screen.getByRole('button', { name: 'Sound (muted)' })).toBeInTheDocument();
  });
});
