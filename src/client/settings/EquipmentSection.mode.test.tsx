import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../../domain/settings';

const db = vi.hoisted(() => ({ settings: undefined as Settings | undefined }));

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: {
        get: () => Promise.resolve(db.settings),
        put: (s: Settings) => {
          db.settings = s;
          return Promise.resolve();
        },
      },
      players: { list: () => Promise.resolve([]), put: () => Promise.resolve() },
    }),
}));

import { DEFAULT_SETTINGS } from '../../domain/settings';
import { loadSettings, resetSettingsForTests } from '../data/useSettings';
import { setLang } from '../i18n';
import { EquipmentSection } from './EquipmentSection';

beforeEach(() => {
  setLang('en');
  resetSettingsForTests();
});
afterEach(() => {
  db.settings = undefined;
});

const renderSection = () =>
  render(
    <MemoryRouter>
      <EquipmentSection />
    </MemoryRouter>,
  );

describe('bike card (one source of truth)', () => {
  it('an old stored profile (no mode) shows as a smart trainer, and a new bike saves every field', async () => {
    const old = {
      ...DEFAULT_SETTINGS,
      equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
    };
    delete old.resistanceMode;
    db.settings = old;
    await loadSettings();
    renderSection();
    expect(screen.getByTestId('bike-card')).toHaveAttribute('data-kind', 'smart');
    // No loose switches or "Ramps" left to contradict the bike.
    expect(screen.queryByRole('radiogroup', { name: 'Ramps' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Bike shows watts' })).toBeNull();
    fireEvent.click(screen.getByTestId('bike-redo'));
    fireEvent.click(screen.getByTestId('bike-kind-knob'));
    fireEvent.click(screen.getByTestId('bike-next'));
    const details = screen.getByTestId('bike-details');
    fireEvent.click(within(details).getByRole('radio', { name: 'No' }));
    fireEvent.click(screen.getByTestId('bike-next'));
    await waitFor(() => expect(db.settings?.resistanceMode).toBe('knob'));
    expect(db.settings?.equipment).toMatchObject({ showsWatts: false, showsCadence: false });
  });

  it('a fresh profile is a plain knob bike: the strap only, never "Connect trainer"', async () => {
    await loadSettings();
    renderSection();
    expect(screen.getByTestId('bike-card')).toHaveAttribute('data-kind', 'knob');
    expect(screen.getByTestId('bike-card')).toHaveTextContent('Indoor bike');
    expect(screen.queryByRole('button', { name: 'Connect trainer' })).toBeNull();
    expect(screen.queryByTestId('trainer-test-open')).toBeNull();
  });

  it('a knob saved with watts reads as knob + power meter and offers the trainer row', async () => {
    db.settings = {
      ...DEFAULT_SETTINGS,
      resistanceMode: 'knob',
      equipment: { ...DEFAULT_SETTINGS.equipment, showsWatts: true },
    };
    await loadSettings();
    renderSection();
    expect(screen.getByTestId('bike-card')).toHaveAttribute('data-kind', 'knobPower');
  });

  it('the cadence tile switch is kept, folded under More', async () => {
    await loadSettings();
    renderSection();
    const more = screen.getByTestId('equipment-more');
    fireEvent.click(within(more).getByRole('switch', { name: 'Hide the cadence tile' }));
    await waitFor(() => expect(db.settings?.equipment.hideRpmTile).toBe(true));
  });

  const hints = () => screen.queryByRole('switch', { name: 'Show where to hold the bar' });
  it('the hand hints are on and can be turned off', async () => {
    await loadSettings();
    renderSection();
    expect(hints()).toBeChecked();
    fireEvent.click(hints()!);
    await waitFor(() => expect(db.settings?.handHints).toBe(false));
  });

  it('a smart trainer has no hand hints', async () => {
    db.settings = { ...DEFAULT_SETTINGS, resistanceMode: 'smart' };
    await loadSettings();
    renderSection();
    expect(hints()).toBeNull();
  });
});
