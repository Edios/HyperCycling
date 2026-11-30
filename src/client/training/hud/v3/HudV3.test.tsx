import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../../../domain/player';
import type { Segment } from '../../../../domain/segments';
import type { LiveMeasures } from '../../live-measures';
import type { TrainingView } from '../../view';
import type { TrainerHud } from '../ErgControls';
import { HudV3, type HudV3Props } from './HudV3';
import type { HudV3Layout } from './model';
import { baseItems } from './custom-layout';

function seg(p: Partial<Segment> & { index: number; startSec: number }): Segment {
  return {
    kind: 'steady',
    durationSec: 60,
    ftpPctStart: 70,
    ftpPctEnd: 70,
    effortStart: 4,
    effortEnd: 4,
    blockId: `b${p.index}`,
    rep: 1,
    reps: 1,
    ...p,
  };
}

const segments = [
  seg({ index: 0, startSec: 0, rpm: 90, label: 'Tempo' }),
  seg({ index: 1, startSec: 60, effortStart: 8, effortEnd: 8, rpm: 70, position: 'standing' }),
];

const view = (over: Partial<TrainingView> = {}): TrainingView => ({
  segment: segments[0]!,
  next: segments[1]!,
  nextColor: '#ff8c2a',
  index: 0,
  total: 2,
  effort: 4,
  ftpPct: 70,
  labelKey: 'endurance',
  color: '#35d07f',
  remainingSec: 30,
  durationSec: 60,
  elapsedSec: 30,
  position: 'seated',
  stepIndex: 0,
  stepCount: 1,
  nextStepInSec: null,
  resistanceCommand: null,
  pulse: false,
  ...over,
});

const riders: Player[] = [
  { id: 'a', name: 'Ania', ftp: 200, isMe: true },
  { id: 't', name: 'Tomek', ftp: 300 },
];

const trainer = (over: Partial<TrainerHud> = {}): TrainerHud => ({
  watts: 140,
  targetW: 140,
  level: 4,
  targetLevel: 4,
  status: 'erg',
  enabled: true,
  biasPct: 0,
  onToggle: vi.fn(),
  onNudge: vi.fn(),
  onRetry: vi.fn(),
  ...over,
});

const sensors: LiveMeasures = {
  signal: 'live',
  cadence: { rpm: 88, target: 90, judgement: 'ok', band: { low: 85, high: 95 } },
  hr: { bpm: 148, zone: 3, noContact: false },
};

function renderHud(over: Partial<HudV3Props> = {}) {
  const props: HudV3Props = {
    layout: 'classic',
    withPlayers: false,
    view: view(),
    segments,
    players: [],
    showsWatts: true,
    rpmIsTarget: true,
    hideRpmTile: false,
    reducedMotion: true,
    glass: false,
    workoutName: 'HIIT 30',
    controls: <div data-testid="controls-stub" />,
    coach: <div data-testid="coach-stub">Stand up</div>,
    ...over,
  };
  return render(<HudV3 {...props} />);
}

describe('HudV3 zones', () => {
  it('draws the five zones and keeps the coach in its own slot', () => {
    renderHud();
    expect(screen.getByTestId('effort-group')).toHaveAttribute('data-zone', 'power');
    expect(screen.getByTestId('rpm-value')).toHaveAttribute('data-zone', 'cadence');
    expect(screen.getByTestId('next-block')).toHaveAttribute('data-zone', 'next');
    expect(screen.getByTestId('block-timer')).toHaveAttribute('data-zone', 'time');
    expect(screen.getByTestId('timeline')).toBeInTheDocument();
    // The coach plate is never inside a tile.
    const slot = screen.getByTestId('coach-slot');
    expect(within(slot).getByTestId('coach-stub')).toBeInTheDocument();
    expect(slot.closest('[data-zone]')).toBeNull();
    // Total time sits above the axis, the time tile shows the block only.
    expect(screen.getByTestId('timeline')).toHaveTextContent('0:30 / 2:00');
    expect(screen.getByTestId('block-timer-value')).toHaveTextContent('0:30');
  });

  it('next section: effort, rpm, length and position, without "in 0:30" (review v3)', () => {
    renderHud();
    const next = screen.getByTestId('next-block');
    expect(next).toHaveAttribute('data-effort', '8');
    expect(next).toHaveTextContent('Next section');
    expect(next).not.toHaveTextContent('in 0:30');
    expect(next).toHaveTextContent('70');
    expect(screen.getByTestId('next-duration')).toHaveTextContent('1:00');
    expect(next).toHaveTextContent('Standing');
  });

  it('cadence and the next block target carry the rpm unit (F2)', () => {
    renderHud({ live: sensors });
    expect(screen.getByTestId('rpm-value')).toHaveTextContent(/88\s*rpm/);
    expect(screen.getByTestId('next-rpm')).toHaveTextContent('70');
    expect(screen.getByTestId('next-rpm').nextElementSibling).toHaveTextContent('rpm');
  });

  it('the last block says Finish', () => {
    renderHud({ view: view({ next: undefined, segment: segments[1]!, index: 1 }) });
    expect(screen.getByTestId('next-block')).toHaveAttribute('data-finish', 'true');
    expect(screen.getByTestId('next-block')).toHaveTextContent('Finish');
  });

  it('the block rail lights the share that is left', () => {
    renderHud();
    const rail = screen.getByRole('progressbar', { name: 'Time left' });
    expect(rail).toHaveAttribute('aria-valuenow', '50');
    expect(rail).toHaveAttribute('data-lit', '8');
  });

  it('pulses the clock in the last seconds (not with reduced motion)', () => {
    const { rerender } = renderHud({ view: view({ pulse: true }), reducedMotion: false });
    expect(screen.getByTestId('block-timer')).toHaveAttribute('data-pulse', 'true');
    rerender(
      <HudV3
        layout="classic"
        withPlayers={false}
        view={view({ pulse: true })}
        segments={segments}
        players={[]}
        showsWatts
        rpmIsTarget
        hideRpmTile={false}
        reducedMotion
        glass={false}
        workoutName="HIIT 30"
        controls={null}
        coach={null}
      />,
    );
    expect(screen.getByTestId('block-timer')).toHaveAttribute('data-pulse', 'false');
  });
});

describe('HudV3 training data', () => {
  it('without sensors: the effort ring and the cadence ring with the target, no heart rate', () => {
    renderHud();
    expect(screen.getByTestId('effort-value-number')).toHaveTextContent('04');
    expect(screen.getByTestId('effort-ring-word')).toHaveTextContent('Effort');
    // Review v3: the target cadence inside the pulsing ring, labelled "target".
    expect(screen.getByTestId('rpm-value')).toHaveAttribute('data-mode', 'ring');
    const ring = screen.getByTestId('cadence-ring');
    expect(within(ring).getByTestId('rpm-value-number')).toHaveTextContent('90');
    expect(ring).toHaveTextContent(/90\s*rpm\s*target/);
    expect(screen.queryByTestId('cadence-bar')).toBeNull();
    expect(screen.queryByTestId('hr-zone-panel')).toBeNull();
    expect(screen.queryByTestId('power-axis')).toBeNull();
  });

  it('ERG on: watts in the ring, the power axis with the target band, "Power target 100%"', () => {
    renderHud({ trainer: trainer(), live: sensors });
    expect(screen.getByTestId('trainer-power')).toHaveTextContent('140');
    expect(screen.getByTestId('effort-ring-word')).toHaveTextContent('W');
    expect(screen.getByTestId('power-axis')).toBeInTheDocument();
    expect(screen.getByTestId('power-bar')).toHaveAttribute('data-in', 'true');
    const target = screen.getByTestId('erg-target');
    expect(target).toHaveAccessibleName('Power target');
    expect(target).toHaveTextContent('Power target100%');
    expect(within(target).getByRole('button', { name: 'Easier by 5%' })).toBeInTheDocument();
    expect(within(target).getByRole('button', { name: 'Harder by 5%' })).toBeInTheDocument();
  });

  it('the ± buttons nudge the target, which reads as a percentage of the plan', () => {
    const hud = trainer({ biasPct: 5 });
    renderHud({ trainer: hud });
    expect(screen.getByTestId('erg-bias')).toHaveTextContent('105%');
    fireEvent.click(screen.getByTestId('erg-harder'));
    expect(hud.onNudge).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByTestId('erg-easier'));
    expect(hud.onNudge).toHaveBeenLastCalledWith(-1);
  });

  it('ERG off: watts still in the ring, no ± target', () => {
    renderHud({ trainer: trainer({ enabled: false, status: 'manual' }) });
    expect(screen.getByTestId('trainer-power')).toHaveTextContent('140');
    expect(screen.queryByTestId('erg-target')).toBeNull();
    expect(screen.getByTestId('erg-toggle')).toHaveTextContent('ERG off');
  });

  it('cadence: the icon and the range bar follow how far the legs are from the target', () => {
    renderHud({
      live: {
        ...sensors,
        cadence: { rpm: 70, target: 90, judgement: 'low', band: { low: 85, high: 95 } },
      },
    });
    expect(screen.getByTestId('rpm-value-number')).toHaveTextContent('70');
    expect(screen.getByTestId('cadence-icon')).toHaveAttribute('data-state', 'off');
    expect(screen.getByTestId('cadence-bar')).toHaveAttribute('data-in', 'false');
    expect(screen.getByTestId('rpm-value')).toHaveTextContent('Pedal faster');
  });

  it('a cadence sensor or a smart trainer keeps the number and the bar, no ring', () => {
    const { unmount } = renderHud({ live: sensors });
    expect(screen.queryByTestId('cadence-ring')).toBeNull();
    expect(screen.getByTestId('cadence-bar')).toBeInTheDocument();
    unmount();
    renderHud({ trainer: trainer(), live: { signal: 'live' } });
    expect(screen.queryByTestId('cadence-ring')).toBeNull();
    expect(screen.getByTestId('rpm-value')).not.toHaveAttribute('data-mode', 'ring');
  });

  it('a knob bike gets the command big, first in its row, flashing on a new step (A1)', () => {
    const { unmount } = renderHud({
      knobCommand: true,
      reducedMotion: false,
      view: view({ resistanceCommand: 'add', stepIndex: 1, stepCount: 4 }),
    });
    const cmd = screen.getByTestId('resistance-command');
    expect(cmd).toHaveTextContent('Turn up');
    expect(cmd).toHaveAttribute('data-command', 'add');
    expect(cmd.className).toMatch(/cmdFlash/);
    expect(cmd.parentElement?.firstElementChild).toBe(cmd);
    unmount();
    // Reduced motion: the same big command, no flash.
    renderHud({ knobCommand: true, view: view({ resistanceCommand: 'hold' }) });
    expect(screen.getByTestId('resistance-command').className).not.toMatch(/cmdFlash/);
  });

  it('a smart trainer has no knob command', () => {
    renderHud({ knobCommand: false, trainer: trainer(), view: view({ resistanceCommand: 'add' }) });
    expect(screen.queryByTestId('resistance-command')).toBeNull();
  });

  it('heart rate shows its zone of five', () => {
    renderHud({ live: sensors });
    expect(screen.getByTestId('live-hr')).toHaveTextContent('148');
    expect(screen.getByTestId('live-hr-zone')).toHaveAttribute('data-zone', '3');
    expect(screen.getByTestId('live-hr-zone')).toHaveTextContent('zone 3 of 5');
    const cells = screen.getByTestId('hr-bar').querySelectorAll('i');
    expect(cells).toHaveLength(5);
    expect(cells[2]).toHaveAttribute('data-lit', 'true');
    // Only the current zone carries its colour; the others are plain track (review v3).
    expect(cells[2]?.getAttribute('style')).toContain('background');
    for (const i of [0, 1, 3, 4]) expect(cells[i]).not.toHaveAttribute('style');
  });

  it('a silent sensor says so in the data zone', () => {
    renderHud({ live: { ...sensors, signal: 'stale' } });
    expect(screen.getByTestId('live-signal')).toHaveTextContent('No signal');
  });

  it('one rider with watts: the target under the ring, no riders zone', () => {
    renderHud({ players: [riders[0]!], withPlayers: true });
    expect(screen.queryByTestId('players-list')).toBeNull();
    expect(screen.getByTestId('effort-name')).toHaveTextContent('target 140 W');
  });
});

describe('HudV3 riders', () => {
  it('a group ride lists who rides and their watts', () => {
    renderHud({ players: riders, withPlayers: true });
    expect(screen.getByTestId('layout-players')).toBeInTheDocument();
    const list = screen.getByTestId('players-list');
    expect(list).toHaveTextContent('Ania');
    expect(list).toHaveTextContent('140 W');
    expect(list).toHaveTextContent('Tomek');
    expect(list).toHaveTextContent('210 W');
  });
  it('the riders switch off hides the zone', () => {
    renderHud({ players: riders, withPlayers: false });
    expect(screen.getByTestId('layout-solo')).toBeInTheDocument();
    expect(screen.queryByTestId('players-list')).toBeNull();
  });
});

describe('HudV3 layouts', () => {
  it.each<HudV3Layout>(['portrait', 'classic', 'cockpit', 'column'])(
    '%s draws every zone once, ERG and group on',
    (layout) => {
      renderHud({ layout, trainer: trainer(), live: sensors, players: riders, withPlayers: true });
      for (const id of [
        'effort-group',
        'rpm-value',
        'hr-zone-panel',
        'next-block',
        'block-timer',
        'players-list',
        'timeline',
        'coach-slot',
        'erg-target',
      ]) {
        expect(screen.getAllByTestId(id)).toHaveLength(1);
      }
    },
  );

  it('names the layout and the material on the root', () => {
    const { unmount } = renderHud({ layout: 'cockpit', glass: true });
    const root = screen.getByTestId('layout-cockpit');
    expect(root).toHaveAttribute('data-hud', 'v3');
    expect(root).toHaveAttribute('data-material', 'glass');
    unmount();
    renderHud({ layout: 'portrait' });
    expect(screen.getByTestId('layout-portrait')).toHaveAttribute('data-material', 'solid');
  });

  it('portrait: cadence and heart rate share a row, the next block is a tile of its own (v3)', () => {
    renderHud({ layout: 'portrait', live: sensors });
    const cadence = screen.getByTestId('rpm-value');
    const heart = screen.getByTestId('hr-zone-panel');
    const next = screen.getByTestId('next-block');
    expect(cadence.parentElement).toBe(heart.parentElement);
    expect(cadence.parentElement).toHaveAttribute('data-cols', '2');
    expect(next.parentElement).not.toBe(cadence.parentElement);
  });
});

describe('HudV3 Focus mode (R10)', () => {
  it('keeps only the ring with power, the clock, the axis and the coach, bigger (one rider)', () => {
    renderHud({
      focus: true,
      trainer: trainer(),
      live: sensors,
      players: [riders[0]!],
      withPlayers: true,
    });
    expect(screen.getByTestId('layout-solo')).toHaveAttribute('data-focus', 'true');
    expect(screen.getByTestId('effort-group').style.getPropertyValue('--k')).toBe('1.15');
    expect(screen.getByTestId('block-timer').style.getPropertyValue('--k')).toBe('1.12');
    expect(screen.getByTestId('power-axis')).toBeInTheDocument();
    expect(screen.getByTestId('timeline')).toBeInTheDocument();
    expect(screen.getByTestId('coach-slot')).toBeInTheDocument();
    // A single rider: nothing extra.
    for (const id of ['rpm-value', 'hr-zone-panel', 'next-block', 'players-list']) {
      expect(screen.queryByTestId(id), id).toBeNull();
    }
  });

  // Owner (R10 addition): a group ride keeps who rides and their target watts in Focus, dimmed
  // and compact, in a place of its own (never over the ring, the clock or the coach).
  it.each<HudV3Layout>(['portrait', 'classic', 'cockpit', 'column'])(
    '%s: a group ride keeps a dimmed, compact riders list with who and the target watts',
    (layout) => {
      renderHud({ layout, focus: true, players: riders, withPlayers: true });
      const list = screen.getByTestId('players-list');
      expect(list).toHaveAttribute('data-dim', 'true');
      expect(list.style.getPropertyValue('--k')).toBe('0.8');
      expect(list).toHaveTextContent('Ania');
      expect(list).toHaveTextContent('140 W');
      expect(list).toHaveTextContent('Tomek');
      expect(list).toHaveTextContent('210 W');
      // Its own slot: not inside the ring zone, the clock zone or the coach slot.
      for (const id of ['effort-group', 'block-timer', 'coach-slot']) {
        expect(screen.getByTestId(id).contains(list), id).toBe(false);
      }
      for (const id of ['rpm-value', 'next-block']) {
        expect(screen.queryByTestId(id), id).toBeNull();
      }
    },
  );

  it('the riders switch off (G) hides the dimmed list too', () => {
    renderHud({ focus: true, players: riders, withPlayers: false });
    expect(screen.queryByTestId('players-list')).toBeNull();
  });

  it('outside Focus the group list is the regular one', () => {
    renderHud({ players: riders, withPlayers: true });
    expect(screen.getByTestId('players-list')).not.toHaveAttribute('data-dim');
  });
});

describe('HudV3 own layout (R15)', () => {
  it('places every block in its grid cell, the controls and the axis below', () => {
    const items = baseItems('cockpit');
    renderHud({
      layout: 'classic',
      custom: items,
      players: riders,
      withPlayers: true,
      live: sensors,
    });
    const root = screen.getByTestId('layout-custom');
    expect(root).toHaveAttribute('data-layout', 'custom');
    const grid = screen.getByTestId('hud-custom-grid');
    const cell = (id: string) => grid.querySelector(`[data-block="${id}"]`)!;
    expect(cell('power')).toContainElement(screen.getByTestId('effort-group'));
    expect(cell('time')).toContainElement(screen.getByTestId('block-timer'));
    expect(cell('next')).toContainElement(screen.getByTestId('next-block'));
    expect(cell('riders')).toContainElement(screen.getByTestId('players-list'));
    expect(cell('coach')).toContainElement(screen.getByTestId('coach-slot'));
    expect(cell('coach')).toHaveAttribute('data-place', '7,5,10,2');
    expect((cell('coach') as HTMLElement).style.gridColumn).toBe('8 / span 10');
    // The controls and the axis stay outside the grid, where every layout has them.
    expect(grid).not.toContainElement(screen.getByTestId('controls-stub'));
    expect(grid).not.toContainElement(screen.getByTestId('timeline'));
  });

  it('a block with nothing to show leaves its cell empty', () => {
    renderHud({ custom: baseItems('classic') });
    const grid = screen.getByTestId('hud-custom-grid');
    expect(grid.querySelector('[data-block="riders"]')).toBeEmptyDOMElement();
  });

  it('a phone in portrait keeps its one layout', () => {
    renderHud({ layout: 'portrait', custom: baseItems('classic') });
    expect(screen.queryByTestId('hud-custom-grid')).toBeNull();
    expect(screen.getByTestId('layout-portrait')).toHaveAttribute('data-layout', 'portrait');
  });
});
