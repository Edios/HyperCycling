import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLang } from '../i18n';
import {
  RideSheet,
  ScreenParts,
  SoundParts,
  type ScreenPartsProps,
  type SoundPartsProps,
} from './RideSheet';
import { layoutChoices, nextLayout } from './overlay-layouts';
import { effectiveLayout, layoutOptions } from '../setup/model';

afterEach(() => setLang('en'));

function sound(over: Partial<SoundPartsProps> = {}): SoundPartsProps {
  return {
    muted: false,
    onMuted: vi.fn(),
    beeps: true,
    onBeeps: vi.fn(),
    cues: true,
    onCues: vi.fn(),
    ...over,
  };
}

function screenProps(over: Partial<ScreenPartsProps> = {}): ScreenPartsProps {
  return {
    experience: false,
    layout: 'cockpit',
    layoutChoices: layoutChoices('world', true),
    onLayout: vi.fn(),
    axis: 'follow',
    onAxis: vi.fn(),
    background: 'world',
    onBackground: vi.fn(),
    youtubeAvailable: false,
    world: 'scenes',
    onWorld: vi.fn(),
    ...over,
  };
}

describe('the Sound sheet of a ride', () => {
  it('mutes, and has the coach voice, beeps and cues of the setup', () => {
    const p = sound();
    render(<SoundParts {...p} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Mute everything' }));
    expect(p.onMuted).toHaveBeenCalledWith(true);
    expect(screen.getByTestId('coach-voice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Beeps' }));
    expect(p.onBeeps).toHaveBeenCalledWith(false);
    fireEvent.click(screen.getByRole('switch', { name: 'On-screen cues' }));
    expect(p.onCues).toHaveBeenCalledWith(false);
  });

  it('offers the player and the next song only when the ride has music', () => {
    const { rerender } = render(<SoundParts {...sound()} />);
    expect(screen.queryByTestId('part-music')).toBeNull();
    const music = { player: true, onPlayer: vi.fn(), onNextSong: vi.fn() };
    rerender(<SoundParts {...sound({ music })} />);
    const player = screen.getByRole('switch', { name: 'Music player' });
    expect(player).toBeChecked();
    expect(screen.getByTestId('ride-player-hint')).toHaveTextContent('own risk');
    fireEvent.click(player);
    expect(music.onPlayer).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Next song' }));
    expect(music.onNextSong).toHaveBeenCalledTimes(1);
  });
});

describe('the Screen sheet of a ride', () => {
  it('has the block axis', () => {
    const p = screenProps();
    render(<ScreenParts {...p} />);
    const axis = within(screen.getByRole('radiogroup', { name: 'Block axis' }));
    expect(axis.getByRole('radio', { name: 'Follows the ride' })).toBeChecked();
    fireEvent.click(axis.getByRole('radio', { name: 'Whole ride' }));
    expect(p.onAxis).toHaveBeenCalledWith('fixed');
  });

  it('full screen is offered only where the browser has it', () => {
    const { rerender } = render(<ScreenParts {...screenProps()} />);
    expect(screen.queryByRole('button', { name: 'Full screen' })).toBeNull();
    const onFullscreen = vi.fn();
    rerender(<ScreenParts {...screenProps({ onFullscreen })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    expect(onFullscreen).toHaveBeenCalledTimes(1);
  });

  it('an Experience has Lite in place of the background and the world', () => {
    const onBackground = vi.fn();
    const { rerender } = render(
      <ScreenParts {...screenProps({ experience: true, onBackground })} />,
    );
    expect(screen.queryByRole('radiogroup', { name: 'Background' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Road' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Show riders' })).toBeNull();
    fireEvent.click(screen.getByRole('switch', { name: 'Lite (weaker device)' }));
    expect(onBackground).toHaveBeenLastCalledWith('basic');
    rerender(
      <ScreenParts {...screenProps({ experience: true, onBackground, background: 'basic' })} />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Lite (weaker device)' }));
    expect(onBackground).toHaveBeenLastCalledWith('world');
  });

  it('a group in an Experience can still show or hide the riders', () => {
    const riders = { on: true, onChange: vi.fn() };
    render(<ScreenParts {...screenProps({ experience: true, riders })} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Show riders' }));
    expect(riders.onChange).toHaveBeenCalledWith(false);
  });
});

describe('RideSheet', () => {
  it('is named as before the ride, in Polish too', () => {
    setLang('pl');
    render(
      <RideSheet id="devices" onClose={vi.fn()}>
        x
      </RideSheet>,
    );
    expect(screen.getByRole('region', { name: 'Sprzęt' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pauza' })).toBeNull(); // the bar beside it has it
  });

  it('over the control bar it carries Pause and Next itself', () => {
    const ride = { status: 'running' as const, onToggle: vi.fn(), onNext: vi.fn() };
    render(
      <RideSheet id="sound" onClose={vi.fn()} ride={ride}>
        x
      </RideSheet>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next block' }));
    expect(ride.onToggle).toHaveBeenCalledTimes(1);
    expect(ride.onNext).toHaveBeenCalledTimes(1);
  });
});

describe('Experience layouts', () => {
  it('offer the same four HUD v3 layouts, Cockpit by default, also in Lite', () => {
    expect(layoutChoices('basic', true)).toEqual([
      'classic',
      'cockpit',
      'column',
      'focus',
      'bottom',
    ]);
    expect(nextLayout('focus', 'basic', true)).toBe('classic');
    expect(effectiveLayout('basic', undefined, true)).toBe('cockpit');
    expect(effectiveLayout('world', undefined, true)).toBe('cockpit');
    expect(effectiveLayout('basic', 'classic', true)).toBe('classic');
    expect(layoutOptions('basic', true).map((o) => o.value)).toContain('classic');
  });
});
