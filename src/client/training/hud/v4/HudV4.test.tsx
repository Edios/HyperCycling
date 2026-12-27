import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Player } from '../../../../domain/player';
import type { Segment } from '../../../../domain/segments';
import type { LiveMeasures } from '../../live-measures';
import type { TrainingView } from '../../view';
import type { TrainerHud } from '../ErgControls';
import { HudV4, type HudV4Props } from './HudV4';

const seg = (p: Partial<Segment> & { index: number; startSec: number }): Segment => ({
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
});

const segments = [
  seg({ index: 0, startSec: 0, rpm: 90 }),
  seg({ index: 1, startSec: 60, effortStart: 8, ftpPctStart: 110, rpm: 70, position: 'standing' }),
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

const rider = (id: string, ftp: number): Player => ({ id, name: `Rider ${id}`, ftp });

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

const sensors = (rpm: number | null = 88): LiveMeasures => ({
  signal: rpm === null ? 'stale' : 'live',
  cadence: { rpm, target: 90, judgement: null, band: { low: 85, high: 95 } },
  hr: { bpm: rpm === null ? null : 148, zone: 3, noContact: false },
});

function renderHud(over: Partial<HudV4Props> = {}) {
  return render(
    <HudV4
      layout="classic"
      withPlayers
      view={view()}
      segments={segments}
      players={[]}
      showsWatts={false}
      hideRpmTile={false}
      reducedMotion
      workoutName="HIIT 30"
      controls={<div />}
      coach={<div data-testid="coach-stub" />}
      {...over}
    />,
  );
}

const rides: [string, Partial<HudV4Props>][] = [
  ['knob bike', {}],
  ['a rider alone with watts', { showsWatts: true, players: [rider('a', 200)] }],
  ['a group', { showsWatts: true, players: [rider('a', 200), rider('b', 300)] }],
  ['smart trainer', { showsWatts: true, trainer: trainer(), live: sensors() }],
];

const LAYOUTS = [
  ['classic', false],
  ['cockpit', false],
  ['column', false],
  ['focus', false],
  ['bottom', false],
  ['portrait', true],
  ['focus', true],
  ['bottom', true],
] as const;

describe('HudV4: the Duet', () => {
  for (const [name, props] of rides) {
    for (const [layout, upright] of LAYOUTS) {
      it(`${name}, ${layout}${upright ? ' upright' : ''}: effort and cadence are in one tile, once each`, () => {
        const { container } = renderHud({ ...props, layout, upright });
        const effort = container.querySelectorAll('[data-duet="effort"]');
        const cadence = container.querySelectorAll('[data-duet="cadence"]');
        expect(effort).toHaveLength(1);
        expect(cadence).toHaveLength(1);
        expect(effort[0]!.closest('[data-tile]')).toBe(cadence[0]!.closest('[data-tile]'));
        expect(effort[0]!.closest('[data-tile]')).toHaveAttribute('data-tile', 'duet');
      });
    }
  }

  it('shows a knob bike the level, the target cadence and the heart rate of a paired strap', () => {
    renderHud({ live: { signal: 'live', hr: { bpm: 150, zone: 3, noContact: false } } });
    expect(screen.getByTestId('effort-value-number')).toHaveTextContent(/^4$/);
    expect(screen.getByTestId('rpm-value-number')).toHaveTextContent(/^90$/);
    expect(screen.getByTestId('live-hr')).toHaveTextContent('150');
    expect(screen.queryByTestId('solo-target')).toBeNull();
    expect(screen.getByTestId('position-badge')).toHaveTextContent('Seated');
  });

  it('gives a rider alone their target watts, a group a list of everyone’s', () => {
    const { unmount } = renderHud({ showsWatts: true, players: [rider('a', 200)] });
    expect(screen.getByTestId('solo-target')).toHaveTextContent('140');
    // No heading: the number with its unit, and no bolt, which would say it is a live reading.
    expect(screen.getByRole('group', { name: 'Target, watts' })).toHaveTextContent(/^140W$/);
    expect(screen.queryByTestId('live-bolt')).toBeNull();
    expect(screen.getByTestId('next-watts')).toHaveTextContent('220 W');
    expect(screen.queryByTestId('players-list')).toBeNull();
    unmount();
    renderHud({ showsWatts: true, players: [rider('a', 200), rider('b', 300)] });
    const list = within(screen.getByTestId('players-list')).getAllByRole('listitem');
    expect(list.map((li) => li.textContent)).toEqual(['Rider a140', 'Rider b210']);
    expect(screen.queryByTestId('solo-target')).toBeNull();
  });

  it('on a trainer shows the readings against their targets and the next watts', () => {
    renderHud({ trainer: trainer(), live: sensors(), riderFtp: 200, showsWatts: true });
    expect(screen.getByTestId('trainer-power')).toHaveTextContent('140');
    expect(screen.getByTestId('power-target')).toHaveTextContent('target 140');
    expect(screen.getByTestId('cadence-target')).toHaveTextContent('target 90');
    expect(screen.getByTestId('cadence-ring')).toHaveAttribute('data-gauge', 'true');
    expect(screen.getByTestId('needle')).toBeInTheDocument();
    expect(screen.getByTestId('live-hr')).toHaveTextContent('148');
    expect(screen.getByTestId('next-main')).toHaveTextContent('220 W');
    // Sitting is the default on a trainer: not worth a word.
    expect(screen.queryByTestId('position-badge')).toBeNull();
  });

  it('shows the heart rate of a paired strap on every bike, in every layout, once', () => {
    const hr = { bpm: 151, zone: 3, noContact: false } as const;
    for (const props of [
      {},
      { showsWatts: true, players: [rider('a', 200)] },
      { showsWatts: true, players: [rider('a', 200), rider('b', 300)] },
    ])
      for (const [layout, upright] of LAYOUTS) {
        const { unmount } = renderHud({ ...props, layout, upright, live: { signal: 'live', hr } });
        expect(screen.getByTestId('live-hr')).toHaveTextContent('151');
        unmount();
      }
    renderHud();
    expect(screen.queryByTestId('live-hr')).toBeNull();
  });

  it('names the next block in its heading, but not twice', () => {
    const next = (label?: string) =>
      view({ next: { ...segments[1]!, ...(label ? { label } : {}) } });
    const heading = () => screen.queryByTestId('next-section')?.textContent;
    const { unmount } = renderHud({ view: next('Standing climb') });
    expect(heading()).toBe('Next · Standing climb');
    unmount();
    const plain = renderHud({ view: next() });
    expect(heading()).toBeUndefined();
    const effort = plain.container.querySelector('[data-tile="next"] [data-fit]')!.textContent!;
    plain.unmount();
    renderHud({ view: next(effort) });
    expect(heading()).toBeUndefined();
  });

  it('captions the cadence once, above its ring, when no sensor measures it', () => {
    const text = (el: Element | null) => el?.textContent;
    for (const [layout, upright] of LAYOUTS) {
      const { container, unmount } = renderHud({ layout, upright });
      const dial = container.querySelector('[data-duet="cadence"]');
      expect(text(dial)?.replace('90', '')).toBe('Cadence');
      expect(dial?.firstElementChild).toHaveTextContent(/^Cadence$/);
      expect(dial?.querySelectorAll('svg')).toHaveLength(1);
      unmount();
    }
    const free = view({ segment: seg({ index: 0, startSec: 0 }) });
    const { container } = renderHud({ view: free });
    expect(text(container.querySelector('[data-duet="cadence"]'))).toBe('Your own pace—');
  });

  it('tells a measured cadence from its target: the name above, the target under the ring', () => {
    const { container } = renderHud({ trainer: trainer(), live: sensors() });
    const dial = container.querySelector('[data-duet="cadence"]')!;
    expect(dial.firstElementChild).toHaveTextContent(/^Cadence$/);
    expect(dial.lastElementChild).toHaveTextContent('target 90');
  });

  it('tells a knob bike when to turn the resistance, in every layout, and never to hold', () => {
    for (const [layout, upright] of LAYOUTS) {
      const { unmount } = renderHud({
        layout,
        upright,
        knobCommand: true,
        view: view({ resistanceCommand: 'add' }),
      });
      expect(screen.getByTestId('resistance-command')).toHaveTextContent('Turn up');
      unmount();
    }
    const shown = (over: Partial<HudV4Props>): string | undefined => {
      const { unmount } = renderHud(over);
      const text = screen.queryByTestId('resistance-command')?.textContent ?? undefined;
      unmount();
      return text;
    };
    const ease = view({ resistanceCommand: 'ease' });
    expect(shown({ knobCommand: true, view: ease })).toBe('Ease off');
    expect(shown({ knobCommand: true, view: view({ resistanceCommand: 'hold' }) })).toBeUndefined();
    expect(shown({ view: ease })).toBeUndefined();
    expect(shown({ knobCommand: true, trainer: trainer(), view: ease })).toBeUndefined();
  });

  it('says which way to go when off target', () => {
    renderHud({ trainer: trainer({ watts: 100 }), live: sensors(110) });
    expect(screen.getByTestId('power-target')).toHaveTextContent('▲ to 140');
    expect(screen.getByTestId('cadence-target')).toHaveTextContent('▼ to 90');
  });

  it('a lost signal is dashes and a message, never an old number', () => {
    renderHud({ trainer: trainer({ watts: null }), live: sensors(null) });
    expect(screen.getByTestId('trainer-power')).toHaveTextContent('—');
    expect(screen.getByTestId('rpm-value-number')).toHaveTextContent('—');
    expect(screen.getByTestId('live-hr')).toHaveTextContent('—');
    expect(screen.queryByTestId('needle')).toBeNull();
    expect(screen.getByTestId('live-signal')).toBeInTheDocument();
  });

  it.each(['classic', 'cockpit', 'column', 'focus', 'bottom', 'portrait'] as const)(
    '%s says the strap is off the skin and how much of the block was on target',
    (layout) => {
      const live = { ...sensors(), hr: { bpm: null, zone: null, noContact: true } };
      renderHud({ layout, trainer: trainer({ blockScore: 87 }), live });
      expect(screen.getByTestId('hr-no-contact')).toHaveTextContent('Strap not touching skin');
      expect(screen.queryByTestId('live-hr')).toBeNull();
      expect(screen.getAllByTestId('block-score')[0]).toHaveTextContent('87% on target');
    },
  );

  it('shows no block score without one, or without a power reading', () => {
    const { unmount } = renderHud({ trainer: trainer({ blockScore: null }), live: sensors() });
    expect(screen.queryByTestId('block-score')).toBeNull();
    unmount();
    renderHud({ trainer: trainer({ blockScore: 87, watts: null }), live: sensors(null) });
    expect(screen.queryByTestId('block-score')).toBeNull();
  });

  it('tells the rider when the trainer does not hold the target', () => {
    renderHud({ trainer: trainer({ status: 'blocked' }), live: sensors() });
    expect(screen.getByTestId('erg-alert')).toBeInTheDocument();
  });

  it('calls the change of position ahead of time', () => {
    renderHud({ view: view({ upcomingPosition: 'standing', upcomingInSec: 5 }) });
    const badge = screen.getByTestId('position-badge');
    expect(badge).toHaveTextContent('Stand up in 5 s');
    expect(badge.querySelector('svg')).toHaveAttribute('data-position', 'standing');
    expect(badge).not.toHaveAttribute('data-animated');
  });

  it('keeps the dash when the block has no target cadence, and hides the dial on request', () => {
    const free = view({ segment: seg({ index: 0, startSec: 0 }) });
    const { unmount } = renderHud({ view: free });
    expect(screen.getByTestId('rpm-value-number')).toHaveTextContent('—');
    unmount();
    renderHud({ hideRpmTile: true });
    expect(screen.queryByTestId('rpm-value')).toBeNull();
  });
});

describe('HudV4: every layout', () => {
  const group = { showsWatts: true, players: [rider('a', 200), rider('b', 300)] };
  const ids = (el: Element) =>
    [...el.querySelectorAll('[data-tile]')].map((tile) => tile.getAttribute('data-tile'));

  for (const [layout, upright] of LAYOUTS) {
    it(`${layout}${upright ? ' upright' : ''}: time, next section and riders are there once`, () => {
      const { container } = renderHud({ ...group, layout, upright });
      expect(screen.getAllByTestId('block-timer-value')).toHaveLength(1);
      expect(screen.getAllByTestId('next-main')).toHaveLength(1);
      expect(within(screen.getByTestId('players-list')).getAllByRole('listitem')).toHaveLength(2);
      expect(container.querySelectorAll('[data-testid="timeline"]')).toHaveLength(1);
    });
  }

  it('Column keeps its board on the left and the riders apart from it (P2)', () => {
    const { container } = renderHud({ ...group, layout: 'column' });
    const board = screen.getByTestId('effort-group').parentElement!;
    expect(ids(board)).toEqual(['time', 'duet', 'next']);
    expect(ids(container)).toContain('group');
  });

  it('Focus on a trainer shows numbers with their targets, not dials', () => {
    const { container } = renderHud({ ...rides[3]![1], layout: 'focus' });
    expect(container.querySelector('[data-testid="effort-ring"]')).toBeNull();
    expect(screen.getByTestId('trainer-power')).toHaveTextContent(/^140$/);
    expect(screen.getByTestId('power-target')).toHaveTextContent('140 W');
    expect(screen.getByTestId('cadence-target')).toHaveTextContent('90');
    expect(screen.getByTestId('cadence-zone')).toHaveAttribute('data-zone', 'in');
  });
});

describe('HudV4: the other tiles', () => {
  it('time: the clock, and that the ride is paused', () => {
    const { unmount } = renderHud();
    expect(screen.getByTestId('block-timer-value')).toHaveTextContent('0:30');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    unmount();
    renderHud({ paused: true });
    expect(screen.getByTestId('block-timer')).toHaveTextContent('Paused');
  });

  it('the caption counts blocks and time; the last block says Finish', () => {
    renderHud({ view: view({ next: undefined }) });
    expect(screen.getByTestId('ride-caption')).toHaveTextContent('HIIT 30');
    expect(screen.getByTestId('block-counter')).toHaveTextContent('1');
    expect(screen.getByTestId('ride-caption')).toHaveTextContent('0:30 / 2:00');
    expect(screen.getByTestId('next-block')).toHaveTextContent('Finish');
  });

  it('is glass over a scene, solid without one', () => {
    const { container, unmount } = renderHud();
    expect(container.querySelector('[data-hud="v4"]')).toHaveAttribute('data-material', 'solid');
    unmount();
    const { container: over } = renderHud({ backdrop: 'desert' });
    expect(over.querySelector('[data-hud="v4"]')).toHaveAttribute('data-material', 'glass');
    expect(over.querySelector('[data-hud="v4"]')).toHaveAttribute('data-bright', 'true');
  });
});

describe('HudV4: the sprint (H11)', () => {
  const sprint = seg({ index: 1, startSec: 60, durationSec: 20, effortStart: 10, effortEnd: 10 });
  const soon = view({ next: sprint, remainingSec: 4 });
  const on = view({ segment: sprint, color: '#ff4d4d', durationSec: 20, remainingSec: 5 });

  for (const [layout, upright] of LAYOUTS)
    it(`${layout}${upright ? ' upright' : ''}: only the Duet tile shines`, () => {
      const { container } = renderHud({ layout, upright, view: on });
      const light = screen.getByTestId('sprint-light');
      expect(light.closest('[data-tile]')).toHaveAttribute('data-tile', 'duet');
      expect(container.querySelector('[data-hud="v4"]')).toHaveAttribute('data-sprint', 'on');
    });

  it('charges before the sprint and drains with it; with reduced motion the light stands still', () => {
    const fill = () => screen.getByTestId('sprint-light').querySelector('i')!.style.transform;
    const shown = (v: TrainingView, reducedMotion: boolean): string => {
      const { unmount } = renderHud({ view: v, reducedMotion });
      const value = fill();
      unmount();
      return value;
    };
    expect(shown(soon, false)).toBe('scaleY(0.6)');
    expect(shown(on, false)).toBe('scaleY(0.25)');
    expect(shown(soon, true)).toBe('scaleY(0)');
    expect(shown(on, true)).toBe('scaleY(1)');
  });

  it('is dark on every other block', () => {
    renderHud();
    expect(screen.queryByTestId('sprint-light')).toBeNull();
  });
});

describe('HudV4: the riders list', () => {
  const players = [rider('a', 200), rider('b', 300)];
  const list = () => within(screen.getByTestId('players-list'));

  it('turns to the watts of the next block in the last five seconds', () => {
    const { unmount } = renderHud({ showsWatts: true, players, view: view({ remainingSec: 6 }) });
    expect(list().getByText('140')).toBeInTheDocument();
    expect(list().getByText('Watts in this block')).toBeInTheDocument();
    unmount();
    renderHud({ showsWatts: true, players, view: view({ remainingSec: 5 }) });
    expect(list().getByText('220')).toBeInTheDocument();
    expect(list().getByText('Watts coming up')).toBeInTheDocument();
  });

  it('keeps the watts to the end of the last block', () => {
    const last = view({ next: undefined, remainingSec: 2 });
    renderHud({ showsWatts: true, players, view: last });
    expect(list().getByText('140')).toBeInTheDocument();
  });

  it('lists all sixteen', () => {
    const many = Array.from({ length: 16 }, (_, i) => rider(`r${i}`, 200));
    renderHud({ showsWatts: true, players: many });
    expect(list().getAllByRole('listitem')).toHaveLength(16);
  });
});

describe('HudV4: what the old ride screen also says', () => {
  it('names the block and counts the steps of a ramp, but not on a trainer', () => {
    const named = view({
      segment: { ...segments[0]!, label: 'Tempo' },
      stepIndex: 1,
      stepCount: 5,
    });
    const { unmount } = renderHud({ view: named });
    expect(screen.getByTestId('block-name')).toHaveTextContent('Tempo');
    expect(screen.getByTestId('step-line')).toHaveTextContent('Step 2/5');
    unmount();
    renderHud({ view: named, trainer: trainer(), live: sensors() });
    expect(screen.queryByTestId('step-line')).toBeNull();
  });

  it('shows the rhythm of a cadence-coach ride in place of the title', () => {
    const live = sensors();
    live.cadence = {
      ...live.cadence!,
      rhythm: {
        scoredSec: 100,
        inBandSec: 82,
        pct: 82,
        streakSec: 75,
        bestStreakSec: 130,
        last: 'in',
      },
    };
    for (const [layout, upright] of LAYOUTS) {
      if (layout === 'bottom') continue; // no caption line there
      const { unmount } = renderHud({ trainer: trainer(), live, layout, upright });
      expect(screen.getByTestId('rhythm-live-pct')).toHaveTextContent('82 %');
      expect(screen.queryByText('HIIT 30')).toBeNull();
      unmount();
    }
  });

  it('says that the signal is gone also when the rider has no FTP (no watts in the ring)', () => {
    renderHud({ live: sensors(null) });
    expect(screen.getByTestId('live-signal')).toBeInTheDocument();
    expect(screen.getByTestId('rpm-value-number')).toHaveTextContent('—');
  });
});
