import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PLAN_SETTINGS,
  type Plan,
  type PlanProgress,
  type PlanSettings,
  type ProgressEntry,
} from '../../domain/plan';
import type { SessionLog } from '../../domain/session-log';
import { type Settings } from '../../domain/settings';
import { METERED_SETTINGS } from '../test-settings';

interface Db {
  settings?: Settings;
  progress: PlanProgress[];
  logs: SessionLog[];
}
const db: Db = { progress: [], logs: [] };

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      workouts: { list: () => Promise.resolve([]) },
      settings: {
        get: () => Promise.resolve(db.settings),
        put: (v: Settings) => {
          db.settings = v;
          return Promise.resolve();
        },
      },
      planProgress: {
        get: (id: string) => Promise.resolve(db.progress.find((p) => p.planId === id)),
      },
      sessionLogs: { list: () => Promise.resolve(db.logs) },
    }),
}));

vi.setConfig({ testTimeout: 20_000 });

import { builtinPlans, builtinWorkouts } from '../data/builtin';
import { resetSettingsForTests } from '../data/useSettings';
import { rideNowRequested } from '../training/ride-again';
import { PlanTab } from './PlanTab';

const plan = builtinPlans.find((p) => !p.loop) as Plan;

function progressFor(
  entries: ProgressEntry[],
  p: Plan = plan,
  settings: PlanSettings = DEFAULT_PLAN_SETTINGS,
): PlanProgress {
  return {
    id: p.id,
    planId: p.id,
    startedAt: '2026-01-01T00:00:00.000Z',
    settings,
    entries,
  };
}

function entry(
  week: number,
  slot: 'progres' | 'freestyle',
  status: 'done' | 'skipped' = 'done',
  p: Plan = plan,
) {
  const workoutId =
    p.weeks[week - 1]?.sessions.find((s) => s.slot === slot)?.workoutId ?? 'unknown';
  return { week, slot, workoutId, status, at: '2026-01-02T10:00:00.000Z' } as ProgressEntry;
}

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function renderTab() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<PlanTab />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  db.settings = METERED_SETTINGS;
  db.progress = [];
  db.logs = [];
  resetSettingsForTests();
});

describe('PlanTab', () => {
  it('without an active plan shows the plan picker, all plans and the way to the wizard', async () => {
    renderTab();
    const empty = await screen.findByTestId('plan-empty');
    expect(within(empty).getByTestId('plan-pick')).toBeInTheDocument();
    expect(within(empty).getAllByTestId('plan-card')).toHaveLength(4);
    expect(within(empty).getByRole('link', { name: 'Plan wizard' })).toHaveAttribute(
      'href',
      '/plans/wizard',
    );
    expect(screen.queryByRole('button', { name: 'Ride' })).not.toBeInTheDocument();
  });

  it('in progress shows header, counts, next session and weeks list', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    db.progress = [progressFor([entry(1, 'progres'), entry(1, 'freestyle', 'skipped')])];
    renderTab();

    expect(await screen.findByRole('heading', { level: 1, name: plan.name })).toBeInTheDocument();
    expect(screen.getByText(/Next session · week 2/)).toBeInTheDocument();
    expect(screen.getByTestId('plan-done')).toHaveTextContent(/^2 of 12 sessions$/);
    expect(screen.getByRole('button', { name: 'Ride' })).toBeEnabled();

    const weeks = screen.getByTestId('weeks-list');
    expect(within(weeks).getAllByRole('listitem')).toHaveLength(plan.weeks.length);
    expect(screen.getByTestId('week-2')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('week-1-progres')).toHaveAttribute('data-status', 'done');
    expect(screen.getByTestId('week-1-freestyle')).toHaveAttribute('data-status', 'skipped');
    expect(screen.getByTestId('week-3-progres')).toHaveAttribute('data-status', 'open');
  });

  it('a fresh plan without stored progress starts at week 1', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    renderTab();
    expect(await screen.findByText(/Next session · week 1/)).toBeInTheDocument();
    expect(screen.getByTestId('plan-done')).toHaveTextContent(/^0 of \d+ sessions$/);
  });

  it('Ride rides at once, with the plan, week and slot in the query', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Ride' }));
    const where = (await screen.findByTestId('where')).textContent ?? '';
    expect(where).toMatch(new RegExp(`^/setup/[^?]+\\?plan=${plan.id}&week=1&slot=progres$`));
    expect(rideNowRequested(/^\/setup\/([^?]+)/.exec(where)![1]!)).toBe(true);
  });

  it('Ride settings opens the same session without starting it', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    renderTab();
    fireEvent.click(await screen.findByTestId('plan-ride-settings'));
    const where = (await screen.findByTestId('where')).textContent ?? '';
    expect(where).toMatch(new RegExp(`^/setup/[^?]+\\?plan=${plan.id}&week=1&slot=progres$`));
    expect(rideNowRequested(/^\/setup\/([^?]+)/.exec(where)![1]!)).toBe(false);
  });

  it('a finished plan says so and offers to choose another', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    const entries: ProgressEntry[] = [];
    plan.weeks.forEach((w, i) => w.sessions.forEach((s) => entries.push(entry(i + 1, s.slot))));
    db.progress = [progressFor(entries)];
    renderTab();
    expect(await screen.findByText('Plan complete')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ride' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Choose a plan' })).toHaveAttribute('href', '/plans');
  });

  it('Swap on a freestyle slot lists freestyle workouts and rides the chosen one', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    db.progress = [progressFor([entry(1, 'progres')])];
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Swap' }));
    const dialog = await screen.findByRole('dialog');
    const choices = within(dialog).getAllByRole('button', { name: /min/ });
    expect(choices.length).toBeGreaterThan(10);
    fireEvent.click(choices[0] as HTMLElement);
    await waitFor(() => expect(screen.getByTestId('where')).toBeInTheDocument());
    expect(screen.getByTestId('where').textContent).toMatch(
      new RegExp(`^/setup/[^?]+\\?plan=${plan.id}&week=1&slot=freestyle$`),
    );
  });

  it('Swap on a progres slot is disabled when the week has no alternative', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    renderTab();
    const swap = await screen.findByRole('button', { name: 'Swap' });
    const week = plan.weeks[0];
    const alt = week?.progresAlt;
    const progres = week?.sessions.find((s) => s.slot === 'progres')?.workoutId;
    if (alt === undefined || alt === progres) {
      expect(swap).toBeDisabled();
      // The reason is visible text, not only a tooltip.
      expect(screen.getByTestId('swap-hint')).toHaveTextContent(/no alternative/i);
    } else {
      expect(swap).toBeEnabled();
      expect(screen.queryByTestId('swap-hint')).toBeNull();
    }
  });

  it('no longer shows the last ridden session line', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    const w = builtinWorkouts[0];
    if (!w) throw new Error('no workouts');
    db.logs = [
      {
        id: 'l1',
        workoutId: w.id,
        startedAt: '2026-01-05T10:00:00.000Z',
        endedAt: '2026-01-05T10:45:00.000Z',
        riddenSec: 2700,
        completed: true,
        playerIds: [],
        config: { background: 'basic', hud: 'solo', playerIds: [], music: false },
      },
    ];
    renderTab();
    await screen.findByTestId('next-session');
    expect(screen.queryByText(/^Last:/)).not.toBeInTheDocument();
  });

  it('badge follows the slot, not the workout category', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    db.progress = [progressFor([entry(1, 'progres')])];
    renderTab();
    const card = await screen.findByTestId('next-session');
    expect(within(card).getByText('Freestyle')).toBeInTheDocument();
    expect(within(card).queryByText('Progres')).not.toBeInTheDocument();
  });

  it('Swap on a progres slot offers the week alternative when there is one', async () => {
    const bf = builtinPlans.find((p) => p.id === 'build-form') as Plan;
    const alt = bf.weeks[0]?.progresAlt as string;
    db.settings = { ...METERED_SETTINGS, activePlanId: bf.id };
    db.progress = [progressFor([], bf)];
    renderTab();
    const swap = await screen.findByRole('button', { name: 'Swap' });
    expect(swap).toBeEnabled();
    fireEvent.click(swap);
    const dialog = await screen.findByRole('dialog');
    const choices = within(dialog).getAllByRole('button', { name: /min/ });
    expect(choices).toHaveLength(1);
    fireEvent.click(choices[0] as HTMLElement);
    expect((await screen.findByTestId('where')).textContent).toBe(
      `/setup/${alt}?plan=build-form&week=1&slot=progres`,
    );
  });

  it('doubleProgres layout serves the progres alternative in the second slot', async () => {
    const bf = builtinPlans.find((p) => p.id === 'build-form') as Plan;
    const alt = bf.weeks[0]?.progresAlt as string;
    db.settings = { ...METERED_SETTINGS, activePlanId: bf.id };
    db.progress = [
      progressFor([entry(1, 'progres', 'done', bf)], bf, {
        ...DEFAULT_PLAN_SETTINGS,
        layout: 'doubleProgres',
      }),
    ];
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Ride' }));
    expect((await screen.findByTestId('where')).textContent).toBe(
      `/setup/${alt}?plan=build-form&week=1&slot=freestyle`,
    );
  });

  it('a looping plan starts its next cycle after a full pass', async () => {
    const loop = builtinPlans.find((p) => p.loop) as Plan;
    db.settings = { ...METERED_SETTINGS, activePlanId: loop.id };
    const entries: ProgressEntry[] = [];
    loop.weeks.forEach((w, i) =>
      w.sessions.forEach((s) => entries.push(entry(i + 1, s.slot, 'done', loop))),
    );
    db.progress = [progressFor(entries, loop)];
    renderTab();
    expect(await screen.findByText(/Next session · week 1/)).toBeInTheDocument();
    expect(screen.queryByText('Plan complete')).not.toBeInTheDocument();
    expect(screen.getByTestId('week-1')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('plan-done')).toHaveTextContent(/^0 of \d+ sessions$/);
  });
});

describe('PlanTab week calendar', () => {
  // Thursday 26 November 2026: the default two-ride week rides Monday (progres) and Thursday.
  const THU = new Date(2026, 10, 26, 18, 0);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(THU);
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    // Started long before this week, so open rides earlier in the week are missed.
    db.progress = [progressFor([])];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const nameOf = (week: number, slot: 'progres' | 'freestyle') => {
    const id = plan.weeks[week - 1]?.sessions.find((x) => x.slot === slot)?.workoutId;
    return builtinWorkouts.find((w) => w.id === id)?.name ?? '';
  };

  it('shows Monday to Sunday with each day state, today selected', async () => {
    renderTab();
    const cal = await screen.findByRole('group', { name: 'This week' });
    const days = within(cal).getAllByRole('button');
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.getAttribute('data-state'))).toEqual([
      'missed',
      'rest',
      'rest',
      'today',
      'rest',
      'rest',
      'rest',
    ]);
    expect(screen.getByTestId('plan-day-3')).toHaveAttribute('aria-pressed', 'true');
    const detail = screen.getByTestId('plan-day-detail');
    expect(within(detail).getByText(nameOf(1, 'freestyle'))).toBeInTheDocument();
  });

  it("Ride on today's day rides that slot", async () => {
    renderTab();
    const detail = await screen.findByTestId('plan-day-detail');
    const ride = within(detail).getByRole('button', { name: `Ride: ${nameOf(1, 'freestyle')}` });
    fireEvent.click(ride);
    expect((await screen.findByTestId('where')).textContent).toMatch(
      new RegExp(`^/setup/[^?]+\\?plan=${plan.id}&week=1&slot=freestyle$`),
    );
  });

  it('tapping another day shows its details with View', async () => {
    renderTab();
    fireEvent.click(await screen.findByTestId('plan-day-0'));
    expect(screen.getByTestId('plan-day-0')).toHaveAttribute('aria-pressed', 'true');
    const detail = screen.getByTestId('plan-day-detail');
    expect(within(detail).getByText(/missed, you can make it up/)).toBeInTheDocument();
    fireEvent.click(within(detail).getByRole('button', { name: `View: ${nameOf(1, 'progres')}` }));
    const where = (await screen.findByTestId('where')).textContent ?? '';
    expect(where).toMatch(new RegExp(`^/setup/[^?]+\\?plan=${plan.id}&week=1&slot=progres$`));
    // Another day: a look at the ride, not a start.
    expect(rideNowRequested(/^\/setup\/([^?]+)/.exec(where)![1]!)).toBe(false);
  });

  it('a rest day says so and offers no ride', async () => {
    renderTab();
    fireEvent.click(await screen.findByTestId('plan-day-5'));
    const detail = screen.getByTestId('plan-day-detail');
    expect(within(detail).getByText(/Recovery is training too/)).toBeInTheDocument();
    expect(within(detail).queryByRole('button')).not.toBeInTheDocument();
  });

  it('a ride done this week shows done and counts in the week progress', async () => {
    db.progress = [
      progressFor([{ ...entry(1, 'progres'), at: new Date(2026, 10, 23, 19, 0).toISOString() }]),
    ];
    renderTab();
    expect(await screen.findByTestId('plan-day-0')).toHaveAttribute('data-state', 'done');
    expect(screen.getByTestId('week-rides')).toHaveTextContent('1 of 2 rides');
    expect(screen.queryByTestId('week-missed')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('plan-day-0'));
    expect(screen.getByText('Done · saved in your history')).toBeInTheDocument();
  });

  it('a week closed earlier this week stays on the calendar', async () => {
    const at = new Date(2026, 10, 24, 19, 0).toISOString();
    db.progress = [
      progressFor([
        { ...entry(1, 'progres'), at },
        { ...entry(1, 'freestyle'), at },
      ]),
    ];
    renderTab();
    expect(await screen.findByText(/Next session · week 2/)).toBeInTheDocument();
    expect(screen.getByTestId('plan-day-0')).toHaveAttribute('data-state', 'done');
    expect(screen.getByTestId('plan-day-3')).toHaveAttribute('data-state', 'done');
    expect(screen.getByTestId('week-rides')).toHaveTextContent('2 of 2 rides');
  });

  it('a plan started today does not call the earlier ride days missed', async () => {
    db.progress = []; // no stored progress: the plan starts now (Thursday)
    renderTab();
    expect(await screen.findByTestId('plan-day-0')).toHaveAttribute('data-state', 'rest');
    expect(screen.getByTestId('plan-day-3')).toHaveAttribute('data-state', 'today');
    expect(screen.getByTestId('week-rides')).toHaveTextContent('0 of 2 rides');
    expect(screen.queryByTestId('week-missed')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('plan-day-0'));
    expect(screen.getByTestId('plan-day-detail')).toHaveTextContent('before the plan started');
  });

  it('three rides a week: the summary names two sessions and an easy ride', async () => {
    db.progress = [progressFor([], plan, { ...DEFAULT_PLAN_SETTINGS, layout: 'plusFreestyle' })];
    renderTab();
    expect(await screen.findByText(/2 sessions \+ 1 easy ride a week/)).toBeInTheDocument();
    expect(screen.getByTestId('week-rides')).toHaveTextContent('0 of 2 rides');
  });

  it('the third ride is a ready easy ride at the plan length, opened without a plan session', async () => {
    db.progress = [progressFor([], plan, { ...DEFAULT_PLAN_SETTINGS, layout: 'plusFreestyle' })];
    renderTab();
    fireEvent.click(await screen.findByTestId('plan-day-4'));
    const detail = screen.getByTestId('plan-day-detail');
    expect(detail).toHaveTextContent('Easy ride (optional)');
    expect(detail).toHaveTextContent('47 min · Zone 2 with Cadence Blocks');
    fireEvent.click(within(detail).getByTestId('plan-day-open'));
    expect((await screen.findByTestId('where')).textContent).toBe(
      `/setup/zone2-cadence-60?extra=${plan.id}`,
    );
  });

  it('a done session shows the workout really ridden, even when the plan has changed since', async () => {
    db.progress = [progressFor([{ ...entry(1, 'progres'), workoutId: 'forty-twenty' }])];
    renderTab();
    expect(await screen.findByTestId('week-1-progres')).toHaveTextContent('40/20');
    expect(screen.getByTestId('week-1-progres')).toHaveAttribute('data-status', 'done');
  });

  it('a skipped slot says skipped and is not counted as missed', async () => {
    db.progress = [progressFor([entry(1, 'progres', 'skipped')])];
    renderTab();
    fireEvent.click(await screen.findByTestId('plan-day-0'));
    expect(screen.getByTestId('plan-day-detail')).toHaveTextContent('skipped');
    expect(screen.getByTestId('plan-day-detail')).not.toHaveTextContent('make it up');
    expect(screen.queryByTestId('week-missed')).not.toBeInTheDocument();
  });

  it('week progress shows the rides, the missed ones and the whole plan', async () => {
    renderTab();
    const card = await screen.findByTestId('week-progress');
    expect(within(card).getByTestId('week-rides')).toHaveTextContent('0 of 2 rides');
    expect(within(card).getByText(/Week 1 of/)).toBeInTheDocument();
    expect(within(card).getByTestId('week-missed')).toHaveTextContent(/1 · you can still ride/);
    expect(within(card).getByRole('img', { name: 'This week: 0 of 2 rides' })).toBeInTheDocument();
  });

  it('Leave plan does nothing until it is confirmed', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    db.progress = [progressFor([entry(1, 'progres')])];
    renderTab();
    const open = await screen.findByRole('button', { name: 'Leave plan' });

    fireEvent.click(open);
    expect(db.settings.activePlanId).toBe(plan.id);
    fireEvent.click(screen.getByRole('button', { name: 'Stay on the plan' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(open);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.settings.activePlanId).toBe(plan.id);
  });

  it('confirmed Leave plan drops the active plan and keeps its history', async () => {
    db.settings = { ...METERED_SETTINGS, activePlanId: plan.id };
    const progress = progressFor([entry(1, 'progres')]);
    db.progress = [progress];
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: 'Leave plan' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Leave plan' }));
    expect(await screen.findByTestId('plan-empty')).toBeInTheDocument();
    expect(db.settings.activePlanId).toBeUndefined();
    expect(db.progress).toEqual([progress]);
  });
});
