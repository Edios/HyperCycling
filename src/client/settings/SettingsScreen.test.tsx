import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExportBundle } from '../../domain/export-bundle';
import type { Player } from '../../domain/player';
import type { Settings } from '../../domain/settings';

const db = vi.hoisted(() => ({
  settings: undefined as Settings | undefined,
  players: [] as Player[],
  failSettingsPut: false,
  replaced: undefined as ExportBundle | undefined,
}));

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: {
        get: () => Promise.resolve(db.settings),
        put: (s: Settings) => {
          if (db.failSettingsPut) return Promise.reject(new Error('disk full'));
          db.settings = s;
          return Promise.resolve();
        },
      },
      players: {
        list: () => Promise.resolve(db.players),
        put: (p: Player) => {
          db.players = db.players.map((x) => (x.id === p.id ? p : x));
          return Promise.resolve();
        },
      },
      exportAll: () =>
        Promise.resolve({
          app: 'hypercycling',
          schemaVersion: 1,
          exportedAt: '2026-10-31T10:00:00.000Z',
          workouts: [],
          players: db.players,
          planProgress: [],
          sessionLogs: [],
          settings: db.settings ?? null,
        }),
      replaceAll: (b: ExportBundle) => {
        db.replaced = b;
        return Promise.resolve();
      },
    }),
}));

import { DEFAULT_EFFORT_TABLE } from '../../domain/effort';
import { METERED_SETTINGS } from '../test-settings';
import { resetSettingsForTests } from '../data/useSettings';
import { setLang } from '../i18n';
import { resetSharedSpotifyProviderForTests } from '../music/spotify/shared';
import { DataSection } from './DataSection';
import { SettingsEffects } from './SettingsEffects';
import { SettingsScreen } from './SettingsScreen';
import { SETTINGS_TABS } from './tabs';

function renderScreen(entry = '/settings') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <SettingsEffects />
      <SettingsScreen />
    </MemoryRouter>,
  );
}

/** A section: its group opened, and opened first when it is a collapsed (rarely used) one. */
const section = async (id: string) => {
  const tab = SETTINGS_TABS.find((x) => (x.columns.flat() as readonly string[]).includes(id));
  if (!tab) throw new Error(`no tab holds ${id}`);
  const head = await screen.findByTestId(`settings-tab-${tab.id}`);
  if (head.getAttribute('aria-expanded') === 'false') fireEvent.click(head);
  const el = await screen.findByTestId(`settings-${id}`);
  const toggle = el.querySelector<HTMLButtonElement>('h3 > button[aria-expanded="false"]');
  if (toggle) fireEvent.click(toggle);
  return el;
};

beforeEach(() => {
  db.settings = undefined;
  db.players = [];
  db.failSettingsPut = false;
  db.replaced = undefined;
  resetSettingsForTests();
  resetSharedSpotifyProviderForTests();
  setLang('en');
});

afterEach(() => {
  setLang('en');
  vi.restoreAllMocks();
});

describe('Settings screen structure', () => {
  const heads = () => screen.getAllByTestId(/^settings-tab-/);
  const openHeads = () =>
    heads()
      .filter((b) => b.getAttribute('aria-expanded') === 'true')
      .map((b) => b.dataset.testid);

  it('has five groups, all closed on a phone, that open and close in place', async () => {
    renderScreen();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => within(h).getByRole('button')),
    ).toEqual(heads());
    for (const name of ['Profile', 'Equipment', 'Sound', 'Screen', 'App']) {
      expect(screen.getByRole('button', { name: new RegExp(`^${name} `) })).toBeInTheDocument();
    }
    expect(openHeads()).toEqual([]);
    fireEvent.click(screen.getByTestId('settings-tab-devices'));
    fireEvent.click(screen.getByTestId('settings-tab-screen'));
    expect(await screen.findByTestId('settings-equipment')).toBeInTheDocument();
    expect(openHeads()).toEqual(['settings-tab-devices', 'settings-tab-screen']);
    fireEvent.click(screen.getByTestId('settings-tab-devices'));
    expect(screen.queryByTestId('settings-equipment')).not.toBeInTheDocument();
    expect(openHeads()).toEqual(['settings-tab-screen']);
  });

  it('keeps exactly one group open on a wide screen', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(min-width: 800px)',
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    try {
      renderScreen();
      expect(await screen.findByTestId('settings-sound')).toBeInTheDocument();
      expect(openHeads()).toEqual(['settings-tab-sound']);
      fireEvent.click(screen.getByTestId('settings-tab-sound'));
      expect(openHeads()).toEqual(['settings-tab-sound']);
      fireEvent.click(screen.getByTestId('settings-tab-app'));
      expect(openHeads()).toEqual(['settings-tab-app']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('has the FTP, weight and max heart rate form of the Profile', async () => {
    db.players = [{ id: 'a', name: 'Ann', ftp: 210, isMe: true }];
    renderScreen('/settings?section=profile');
    const form = await screen.findByTestId('my-data');
    fireEvent.change(within(form).getByLabelText('FTP (W)'), { target: { value: '220' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(db.players[0]?.ftp).toBe(220));
  });

  it('opens the group an old ?section= link names and scrolls to the block', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderScreen('/settings?section=zones');
    const zones = await screen.findByTestId('settings-zones');
    expect(openHeads()).toEqual(['settings-tab-profile']);
    expect(within(zones).getByLabelText('% FTP for level 1')).toBeInTheDocument();
    expect(scroll).toHaveBeenCalled();
  });

  it('opens a collapsed block named by the link', async () => {
    renderScreen('/settings?section=testMode');
    expect(await screen.findByTestId('test-mode-section')).toBeInTheDocument();
  });
});

describe('General', () => {
  it('links to the help pages next to the app', async () => {
    renderScreen();
    const general = await section('general');
    const link = within(general).getByRole('link', { name: 'Help and guides' });
    expect(link).toHaveAttribute('href', `${import.meta.env.BASE_URL}docs/`);
  });

  it('switches the language at once, saves it and sets <html lang>', async () => {
    renderScreen();
    const general = await section('general');
    fireEvent.click(within(general).getByRole('radio', { name: 'Polski' }));
    expect(document.documentElement.lang).toBe('pl');
    expect(screen.getByRole('heading', { level: 1, name: 'Ustawienia' })).toBeInTheDocument();
    await waitFor(() => expect(db.settings?.lang).toBe('pl'));
  });

  it('applies a stored language when the app loads', async () => {
    db.settings = { ...METERED_SETTINGS, lang: 'pl' };
    renderScreen();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ustawienia' }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('pl');
  });

  it('saves the basic theme, which only the old ride screen has', async () => {
    localStorage.setItem('hc.flag.tabliczka', '0');
    try {
      renderScreen();
      const world = await section('world');
      fireEvent.click(within(world).getByRole('radio', { name: 'Light' }));
      await waitFor(() => expect(db.settings?.basicTheme).toBe('light'));
    } finally {
      localStorage.removeItem('hc.flag.tabliczka');
    }
  });

  it('offers no theme with the new ride screen, which is always dark', async () => {
    renderScreen();
    const world = await section('world');
    expect(within(world).queryByRole('radio', { name: 'Light' })).toBeNull();
  });

  it('shows an error toast and goes back to the old language when saving fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderScreen();
    const general = await section('general');
    db.failSettingsPut = true;
    fireEvent.click(within(general).getByRole('radio', { name: 'Polski' }));
    expect(await screen.findByText('Could not save the setting. Try again.')).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.lang).toBe('en'));
  });
});

describe('Devices', () => {
  it('shows the bike as one card, changed through the bike setup', async () => {
    db.settings = METERED_SETTINGS;
    renderScreen();
    const eq = await section('equipment');
    expect(within(eq).getByTestId('bike-card')).toBeInTheDocument();
    expect(within(eq).queryByRole('switch', { name: 'Bike shows watts' })).toBeNull();
    expect(within(eq).queryByRole('switch', { name: 'Bike shows cadence' })).toBeNull();
    fireEvent.click(within(eq).getByRole('switch', { name: 'Hide the cadence tile' }));
    await waitFor(() => expect(db.settings?.equipment.hideRpmTile).toBe(true));
  });
});

describe('Training', () => {
  it('saves sounds and coach and World quality', async () => {
    renderScreen();
    const snd = await section('sound');
    fireEvent.click(within(snd).getByRole('switch', { name: 'Sounds' }));
    await waitFor(() => expect(db.settings?.sounds).toBe(false));
    fireEvent.click(within(snd).getByRole('switch', { name: 'Coach cues' }));
    await waitFor(() => expect(db.settings?.coach).toBe(false));
    const tr = await section('world');
    fireEvent.click(within(tr).getByRole('radio', { name: 'Low' }));
    await waitFor(() => expect(db.settings?.worldQuality).toBe('low'));
    fireEvent.click(within(tr).getByRole('radio', { name: 'Automatic' }));
    await waitFor(() => expect(db.settings?.worldQuality).toBe('auto'));
    fireEvent.click(within(tr).getByRole('radio', { name: 'High' }));
    await waitFor(() => expect(db.settings?.worldQuality).toBe('high'));
    expect(db.settings?.worldQualityPicked).toBe(true);
  });

  it('saves the World world', async () => {
    renderScreen();
    const tr = await section('world');
    expect(within(tr).getByRole('radio', { name: 'Neon tunnel' })).toBeChecked();
    fireEvent.click(within(tr).getByRole('radio', { name: 'Road' }));
    await waitFor(() => expect(db.settings?.worldScene).toBe('road'));
  });

  it('saves the effects intensity as 0..1', async () => {
    renderScreen();
    const tr = await section('world');
    fireEvent.change(within(tr).getByLabelText('Effects intensity'), { target: { value: '40' } });
    await waitFor(() => expect(db.settings?.effectsIntensity).toBe(0.4));
    expect(within(tr).getByText('40%')).toBeInTheDocument();
  });

  it('creates lastSession from defaults when choosing a default background and layout', async () => {
    renderScreen();
    const tr = await section('training');
    // Before the first ride: what the setup would open, the World.
    expect(within(tr).getByRole('radio', { name: 'World' })).toBeChecked();
    fireEvent.click(within(tr).getByRole('radio', { name: 'Basic' }));
    await waitFor(() => expect(db.settings?.lastSession?.background).toBe('basic'));
    fireEvent.click(within(tr).getByRole('radio', { name: 'World' }));
    await waitFor(() => expect(db.settings?.lastSession?.background).toBe('world'));
    expect(db.settings?.lastSession?.playerIds).toEqual([]);
    fireEvent.click(within(tr).getByRole('radio', { name: 'Column' }));
    await waitFor(() => expect(db.settings?.lastSession?.hud).toBe('column'));
  });

  it('saves the block axis, the setting the ride itself uses', async () => {
    renderScreen();
    const tr = await section('training');
    expect(within(tr).getByRole('radio', { name: 'Whole ride' })).toBeChecked();
    fireEvent.click(within(tr).getByRole('radio', { name: 'Follows the ride' }));
    await waitFor(() => expect(db.settings?.axisMode).toBe('follow'));
    expect(within(tr).getByRole('radio', { name: 'Follows the ride' })).toBeChecked();
  });

  it('the music default toggle writes lastSession.music and keeps the rest', async () => {
    renderScreen();
    const tr = await section('music');
    const toggle = await within(tr).findByRole('switch', { name: 'Music on by default' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(db.settings?.lastSession?.music).toBe(false));
    expect(db.settings?.lastSession).toMatchObject({ background: 'world', playerIds: [] });
  });

  it('a default changed here reaches every bike memory, a smart trainer too', async () => {
    const ride = { background: 'basic', hud: 'solo', playerIds: ['a'], music: true } as const;
    const memory = () => ({ ...ride, playerIds: ['a'] });
    db.settings = { ...METERED_SETTINGS, rideMemory: { knobPower: memory(), smart: memory() } };
    renderScreen();
    const tr = await section('music');
    fireEvent.click(await within(tr).findByRole('switch', { name: 'Music on by default' }));
    await waitFor(() => expect(db.settings?.rideMemory?.smart?.music).toBe(false));
    expect(db.settings?.rideMemory?.knobPower?.music).toBe(false);
  });

  it('keeps the rest of an existing lastSession', async () => {
    db.settings = {
      ...METERED_SETTINGS,
      lastSession: { background: 'basic', hud: 'solo', playerIds: ['a'], music: true },
    };
    renderScreen();
    const tr = await section('training');
    fireEvent.click(await within(tr).findByRole('radio', { name: 'YouTube video' }));
    await waitFor(() => expect(db.settings?.lastSession?.background).toBe('youtube'));
    expect(db.settings?.lastSession).toMatchObject({ playerIds: ['a'], music: true });
  });
});

describe('Zones', () => {
  const pctInput = async (level: number) => {
    await section('zones');
    return (await screen.findByLabelText(`% FTP for level ${level}`)) as HTMLInputElement;
  };

  it('lists the 10 levels with their % FTP', async () => {
    renderScreen();
    const zones = await section('zones');
    expect(within(zones).getAllByTestId('zone-row')).toHaveLength(10);
    expect(await pctInput(8)).toHaveValue('100');
    expect(within(zones).getByText('Threshold')).toBeInTheDocument();
  });

  it('shows the HR zone per level and persists the toggle', async () => {
    renderScreen();
    const zones = await section('zones');
    const cells = within(zones).getAllByTestId('zone-hr');
    expect(cells[5]).toHaveTextContent('Z3 · 70–80%');
    fireEvent.click(await within(zones).findByRole('switch', { name: 'Show heart-rate zones' }));
    await waitFor(() => expect(db.settings?.showHrZones).toBe(true));
  });

  it('saves a valid edit', async () => {
    renderScreen();
    fireEvent.change(await pctInput(1), { target: { value: '40' } });
    await waitFor(() => expect(db.settings?.effortTable[0]?.ftpPct).toBe(40));
    expect(db.settings?.effortTable[1]?.ftpPct).toBe(55);
  });

  it('shows an inline error and does not save a table that is not increasing', async () => {
    renderScreen();
    const zones = await section('zones');
    const input = await pctInput(5);
    fireEvent.change(input, { target: { value: '70' } });
    expect(await within(zones).findByText('Must be higher than the level below.')).toBeVisible();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(db.settings).toBeUndefined();
  });

  it('rejects a value out of range and empty input', async () => {
    renderScreen();
    const zones = await section('zones');
    fireEvent.change(await pctInput(10), { target: { value: '500' } });
    expect(await within(zones).findByText('Use a value from 20 to 200.')).toBeVisible();
    fireEvent.change(await pctInput(10), { target: { value: '' } });
    expect(within(zones).getByText('Use a value from 20 to 200.')).toBeVisible();
    expect(db.settings).toBeUndefined();
  });

  it('restores defaults only after confirmation', async () => {
    db.settings = {
      ...METERED_SETTINGS,
      effortTable: DEFAULT_EFFORT_TABLE.map((r) => (r.level === 1 ? { ...r, ftpPct: 30 } : r)),
    };
    renderScreen();
    expect(await pctInput(1)).toHaveValue('30');
    fireEvent.click(screen.getByRole('button', { name: 'Restore defaults' }));
    const dialog = screen.getByRole('dialog', { name: 'Restore default zones?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(db.settings?.effortTable[0]?.ftpPct).toBe(30);

    fireEvent.click(screen.getByRole('button', { name: 'Restore defaults' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(db.settings?.effortTable).toEqual(DEFAULT_EFFORT_TABLE));
    expect(await pctInput(1)).toHaveValue('45');
  });
});

describe('Data', () => {
  const file = (text: string, name = 'backup.json') =>
    new File([text], name, { type: 'application/json' });

  async function pick(f: File) {
    const data = await section('data');
    fireEvent.change(within(data).getByTestId('import-file'), { target: { files: [f] } });
    return data;
  }

  it('exports the data through the download function', async () => {
    const download = vi.fn();
    render(
      <MemoryRouter>
        <DataSection download={download} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Export data' }));
    await waitFor(() => expect(download).toHaveBeenCalled());
    const [blob, name] = download.mock.calls[0] as [Blob, string];
    expect(name).toMatch(/^hypercycling-\d{8}-\d{4}\.json$/);
    expect(blob.type).toBe('application/json');
  });

  const validBundle = JSON.stringify({
    app: 'hypercycling',
    schemaVersion: 1,
    exportedAt: '2026-10-31T10:00:00.000Z',
    workouts: [],
    players: [],
    planProgress: [],
    sessionLogs: [],
    settings: null,
  });

  it('reports a file that is not an export before any confirm, and leaves the data alone', async () => {
    renderScreen();
    await pick(file('{"hello": 1}'));
    expect(await screen.findByTestId('import-result')).toHaveTextContent(
      'Import failed. The file is not a HyperCycling export.',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(db.replaced).toBeUndefined();
  });

  it('reports a file that is not JSON without asking to replace anything', async () => {
    renderScreen();
    await pick(file('nope'));
    expect(await screen.findByTestId('import-result')).toHaveTextContent('not valid JSON');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains invalid data in plain words and keeps the raw detail collapsed', async () => {
    renderScreen();
    await pick(file(JSON.stringify({ ...JSON.parse(validBundle), players: [{ id: 5 }] })));
    const result = await screen.findByTestId('import-result');
    expect(result).toHaveTextContent('The file contains data the app cannot read.');
    const details = within(result).getByTestId('import-details');
    expect(details.tagName).toBe('DETAILS');
    expect(details).not.toHaveAttribute('open');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks before replacing, focuses Cancel, and does nothing on cancel', async () => {
    renderScreen();
    await pick(file(validBundle, 'mine.json'));
    const dialog = await screen.findByRole('dialog', { name: 'Replace all data?' });
    expect(dialog).toHaveTextContent('“mine.json”');
    const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(cancel).toHaveFocus());
    fireEvent.click(cancel);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByTestId('import-result')).not.toBeInTheDocument();
    expect(db.replaced).toBeUndefined();
  });

  it('confirms an export with a toast', async () => {
    render(
      <MemoryRouter>
        <DataSection download={vi.fn()} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Export data' }));
    expect(await screen.findByText('Data exported.')).toBeInTheDocument();
  });

  it('imports a valid bundle and reloads the app', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const reload = vi.fn();
      const bundle: ExportBundle = {
        app: 'hypercycling',
        schemaVersion: 1,
        exportedAt: '2026-10-31T10:00:00.000Z',
        workouts: [],
        players: [{ id: 'z', name: 'Zed', ftp: 222 }],
        planProgress: [],
        sessionLogs: [],
        settings: null,
      };
      render(
        <MemoryRouter>
          <DataSection reload={reload} />
        </MemoryRouter>,
      );
      fireEvent.change(screen.getByTestId('import-file'), {
        target: { files: [file(JSON.stringify(bundle))] },
      });
      fireEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', { name: 'Replace' }),
      );
      expect(await screen.findByText('Import finished. Reloading the app.')).toBeInTheDocument();
      expect(db.replaced?.players[0]?.name).toBe('Zed');
      await vi.advanceTimersByTimeAsync(2000);
      expect(reload).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows where the data lives', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ json: () => Promise.resolve({ dbPath: 'C:/data/x.db' }) })),
    );
    try {
      renderScreen();
      await section('data');
      expect(await screen.findByText('Database file: C:/data/x.db')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('falls back to a generic text when the server does not say', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    try {
      renderScreen();
      await section('data');
      expect(await screen.findByTestId('data-location')).toHaveTextContent(
        'Local database (the location is not available).',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows browser storage on the IndexedDB build', async () => {
    vi.stubEnv('VITE_STORAGE', 'indexeddb');
    try {
      renderScreen();
      await section('data');
      expect(await screen.findByText(/Browser storage \(IndexedDB\)/)).toBeInTheDocument();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('clears the recent YouTube links', async () => {
    db.settings = {
      ...METERED_SETTINGS,
      recentYoutubeUrls: ['https://youtu.be/a', 'https://youtu.be/b'],
    };
    renderScreen();
    const data = await section('data');
    expect(await within(data).findByText('2 saved')).toBeInTheDocument();
    fireEvent.click(within(data).getByRole('button', { name: 'Clear recent links' }));
    await waitFor(() => expect(db.settings?.recentYoutubeUrls).toEqual([]));
    expect(await within(data).findByText('Recent links cleared')).toBeInTheDocument();
    expect(within(data).getByRole('button', { name: 'Clear recent links' })).toBeDisabled();
  });

  it('clearing the recent links also forgets the prefilled setup link', async () => {
    db.settings = {
      ...METERED_SETTINGS,
      recentYoutubeUrls: ['https://youtu.be/a'],
      lastSession: {
        background: 'youtube',
        hud: 'immersive',
        playerIds: [],
        music: false,
        youtubeUrl: 'https://youtu.be/a',
      },
    };
    renderScreen();
    const data = await section('data');
    fireEvent.click(await within(data).findByRole('button', { name: 'Clear recent links' }));
    await waitFor(() => expect(db.settings?.recentYoutubeUrls).toEqual([]));
    expect(db.settings?.lastSession?.youtubeUrl).toBeUndefined();
    expect(db.settings?.lastSession?.background).toBe('youtube');
  });
});
