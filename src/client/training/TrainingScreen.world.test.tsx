import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Player } from '../../domain/player';
import { flattenWorkout } from '../../domain/segments';
import { DEFAULT_SETTINGS, type Settings, type SessionConfig } from '../../domain/settings';
import type { Workout } from '../../domain/workout';
import { resetSettingsForTests } from '../data/useSettings';
import { readDiagScene } from '../diagnostics/scene';
import { useLastResult } from './last-result';
import {
  configureSessionSideEffects,
  resetSessionClock,
  setSessionClock,
  useSessionStore,
} from './session-store';
import { TrainingScreen } from './TrainingScreen';
import { layoutKindOf, nextLayout } from './overlay-layouts';

let stored: Settings | undefined;
vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: { get: () => Promise.resolve(stored), put: () => Promise.resolve() },
    }),
}));

interface CanvasProps {
  quality: string;
  world?: string;
  viewOffsetX?: number;
  onSway?: (x: number, y: number) => void;
  onUnavailable?: () => void;
  onAutoLowered?: () => void;
}
const canvas = vi.hoisted(() => ({ last: undefined as unknown, mounts: 0 }));
vi.mock('../world/WorldCanvas', () => ({
  WorldCanvas: (props: CanvasProps) => {
    canvas.last = props;
    canvas.mounts += 1;
    return <canvas data-testid="world-canvas" />;
  },
}));
const lastCanvas = (): CanvasProps => canvas.last as CanvasProps;

const workout = {
  id: 'w1',
  name: 'Test ride',
  blocks: [
    { kind: 'steady', id: 'a', durationSec: 10, intensity: { effort: 3 }, rpm: 85 },
    { kind: 'steady', id: 'b', durationSec: 10, intensity: { effort: 7 }, rpm: 90 },
  ],
} as unknown as Workout;

const players: Player[] = [
  { id: 'p1', name: 'Mirek', ftp: 250 },
  { id: 'p2', name: 'Ania', ftp: 200 },
];

function load(hud: SessionConfig['hud'], withPlayers = false): void {
  const config: SessionConfig = { background: 'hyperride', hud, playerIds: [], music: false };
  useSessionStore.getState().load({
    workout,
    segments: flattenWorkout(workout),
    config,
    players: withPlayers ? players : [],
  });
}

async function renderScreen() {
  const view = render(
    <MemoryRouter initialEntries={['/train']}>
      <Routes>
        <Route path="/train" element={<TrainingScreen />} />
        <Route path="/summary" element={<div />} />
        <Route path="/" element={<div />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByTestId('training-screen');
  return view;
}

function key(code: string): void {
  act(() => {
    fireEvent.keyDown(window, { code, key: code });
  });
}

beforeEach(() => {
  stored = undefined;
  canvas.last = undefined;
  canvas.mounts = 0;
  resetSettingsForTests();
  useLastResult.getState().clear();
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  setSessionClock(() => 0);
  configureSessionSideEffects({
    wakeLock: { acquire: async () => undefined, release: async () => undefined },
    save: async () => undefined,
    clear: async () => undefined,
  });
});

afterEach(() => {
  useSessionStore.getState().stop();
  configureSessionSideEffects(null);
  resetSessionClock();
  vi.unstubAllGlobals();
});

const layouts = [
  ['cockpit', 'layout-cockpit'],
  ['column', 'layout-column'],
  ['classic', 'layout-solo'],
  // Retired layouts open the World default (Cockpit).
  ['immersive', 'layout-cockpit'],
  ['tunnelTime', 'layout-cockpit'],
] as const;

describe('overlay layouts', () => {
  it.each(layouts)('%s shows the canvas and the HUD pieces', async (hud, testId) => {
    load(hud);
    await renderScreen();
    expect(screen.getByTestId('world-canvas')).toBeInTheDocument();
    const layout = screen.getByTestId(testId);
    for (const id of ['effort-value', 'rpm-value', 'block-timer', 'next-block', 'timeline']) {
      expect(layout.querySelector(`[data-testid="${id}"]`), id).not.toBeNull();
    }
    expect(layout.querySelector('[data-testid="players-list"]')).toBeNull();
    expect(screen.getByTestId('block-timer')).toHaveTextContent('0:10');
    expect(screen.getByTestId('effort-value')).toHaveTextContent('3');
  });

  it('passes the quality setting and no view offset', async () => {
    stored = { ...DEFAULT_SETTINGS, hyperrideQuality: 'low' };
    load('column');
    await renderScreen();
    expect(lastCanvas().quality).toBe('low');
    expect(lastCanvas().viewOffsetX ?? 0).toBe(0);
  });

  it('passes the registered world and lets the quick settings pick another one live', async () => {
    stored = { ...DEFAULT_SETTINGS, hyperrideWorld: 'road' };
    load('immersive');
    await renderScreen();
    expect(lastCanvas().world).toBe('road');
    fireEvent.click(screen.getByRole('button', { name: 'Quick settings' }));
    expect(screen.getByRole('radio', { name: 'Road' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Neon tunnel' }));
    expect(screen.getByRole('radio', { name: 'Neon tunnel' })).toBeChecked();
    expect(lastCanvas().world).toBe('neon-tunnel');
  });

  it('shows the group (two riders) in Cockpit and G toggles it', async () => {
    stored = {
      ...DEFAULT_SETTINGS,
      equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
    }; // the riders panel needs watts (A2)
    load('cockpit', true);
    await renderScreen();
    expect(screen.getByTestId('players-list')).toHaveTextContent('Mirek');
    key('KeyG');
    expect(screen.queryByTestId('players-list')).toBeNull();
    key('KeyG');
    expect(screen.getByTestId('players-list')).toBeInTheDocument();
  });

  it('H cycles Cockpit, Column, Focus and Classic', async () => {
    load('cockpit');
    await renderScreen();
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) {
      seen.push(screen.getByTestId(/^layout-/).dataset['layout'] ?? '');
      key('KeyH');
    }
    expect(seen).toEqual(['cockpit', 'column', 'focus', 'classic']);
    expect(screen.getByTestId('layout-cockpit')).toBeInTheDocument();
  });

  it('uses the glass material over a background', async () => {
    load('cockpit');
    await renderScreen();
    expect(screen.getByTestId('training-screen')).toHaveAttribute('data-material', 'glass');
    expect(screen.getByTestId('layout-cockpit')).toHaveAttribute('data-material', 'glass');
  });

  it('a stored Focus layout opens Focus, one tile (review v3)', async () => {
    load('focus');
    await renderScreen();
    expect(screen.getByTestId('layout-focus')).toBeInTheDocument();
    expect(screen.getByTestId('focus-tile')).toBeInTheDocument();
  });

  it('H keeps the group in every layout', async () => {
    stored = {
      ...DEFAULT_SETTINGS,
      equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
    }; // the riders panel needs watts (A2)
    load('cockpit', true);
    await renderScreen();
    key('KeyH');
    expect(screen.getByTestId('layout-column')).toBeInTheDocument();
    expect(screen.getByTestId('players-list')).toBeInTheDocument();
    // Focus is one tile for the room: no riders panel there, back in the next layout.
    key('KeyH');
    expect(screen.getByTestId('layout-focus')).toBeInTheDocument();
    expect(screen.queryByTestId('players-list')).toBeNull();
    key('KeyH');
    expect(screen.getByTestId('layout-players')).toBeInTheDocument();
    expect(screen.getByTestId('players-list')).toBeInTheDocument();
  });

  it('falls back to the dark Basic layout with a notice when WebGL is unavailable', async () => {
    load('immersive');
    await renderScreen();
    act(() => lastCanvas().onUnavailable?.());
    expect(screen.queryByTestId('world-canvas')).toBeNull();
    expect(screen.getByTestId('layout-solo')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('WebGL');
    expect(screen.getByTestId('training-screen').dataset['theme']).toBe('dark');
    key('KeyH'); // no overlay layouts any more
    expect(screen.getByTestId('layout-solo')).toBeInTheDocument();
  });

  it('tries the 3D background again from the notice', async () => {
    load('immersive');
    await renderScreen();
    act(() => lastCanvas().onUnavailable?.());
    expect(screen.queryByTestId('world-canvas')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('world-canvas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('keeps "Try again" in the quick settings after the notice is gone', async () => {
    load('immersive');
    await renderScreen();
    act(() => lastCanvas().onUnavailable?.());
    expect(screen.queryByTestId('world-canvas')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Quick settings' }));
    const panel = screen.getByTestId('quick-settings');
    expect(panel).toHaveTextContent('The 3D background did not start');
    fireEvent.click(within(panel).getByRole('button', { name: 'Try 3D again' }));
    expect(screen.getByTestId('world-canvas')).toBeInTheDocument();
  });

  it('does not sway when effects are off', async () => {
    stored = { ...DEFAULT_SETTINGS, effectsIntensity: 0 };
    load('immersive');
    await renderScreen();
    expect(lastCanvas().onSway).toBeUndefined();
  });

  it('sways through CSS variables when effects are on', async () => {
    load('immersive');
    await renderScreen();
    const onSway = lastCanvas().onSway;
    expect(onSway).toBeDefined();
    act(() => onSway?.(5.4, -3));
    const root = screen.getByTestId('training-screen');
    expect(root.style.getPropertyValue('--sx')).toBe('5.4px');
    expect(root.style.getPropertyValue('--sy')).toBe('-3.0px');
  });
});

describe('overlay layout rules', () => {
  it('maps stored huds and cycles through every layout', () => {
    expect(layoutKindOf('solo', 'hyperride')).toBe('cockpit');
    expect(layoutKindOf('cockpit', 'hyperride')).toBe('cockpit');
    expect(nextLayout('column', 'hyperride')).toBe('focus');
    expect(nextLayout('focus', 'hyperride')).toBe('classic');
    expect(nextLayout('classic', 'hyperride')).toBe('cockpit');
  });
});

describe('diagnostics and automatic quality', () => {
  // The overlay itself is global (GlobalDiagnostics in Root); the screen only tells it the scene.
  it('publishes no scene unless diagnostics mode is on', async () => {
    load('immersive');
    await renderScreen();
    expect(readDiagScene()).toBeNull();
  });

  it('publishes the scene with the effective quality when diagnostics is on', async () => {
    stored = { ...DEFAULT_SETTINGS, diagnostics: true, hyperrideQuality: 'low' };
    load('immersive');
    const { unmount } = await renderScreen();
    expect(readDiagScene()).toEqual({ scene: 'World / neon-tunnel', quality: 'low' });
    unmount();
    expect(readDiagScene()).toBeNull();
  });

  it('passes automatic quality through and toasts once when it lowers', async () => {
    stored = { ...DEFAULT_SETTINGS, diagnostics: true, hyperrideQuality: 'auto' };
    load('immersive');
    await renderScreen();
    expect(lastCanvas().quality).toBe('auto');
    expect(readDiagScene()?.quality).toBe('high');
    act(() => lastCanvas().onAutoLowered?.());
    expect(screen.getByText('Lowered quality for smoothness')).toBeInTheDocument();
    expect(readDiagScene()?.quality).toBe('low');
  });
});
