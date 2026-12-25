import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const keep = vi.hoisted(() => ({
  due: 5 as number | undefined,
  exportNow: vi.fn(),
  restartReminder: vi.fn(),
}));
vi.mock('../data/keep-data', () => ({
  ridesToBackUp: () => Promise.resolve(keep.due),
  exportNow: keep.exportNow,
  restartReminder: keep.restartReminder,
}));

import { setLang } from '../i18n';
import { BackupReminder } from './BackupReminder';

const saved = () => Promise.resolve();

beforeEach(() => {
  keep.due = 5;
  keep.exportNow.mockReset().mockResolvedValue(undefined);
  keep.restartReminder.mockReset();
  setLang('en');
});
afterEach(() => vi.restoreAllMocks());

describe('BackupReminder', () => {
  it('saves a copy and says where it went', async () => {
    render(<BackupReminder saved={saved} />);
    expect(await screen.findByTestId('backup-reminder')).toHaveTextContent(
      'Rides since the last copy: 5',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save a copy' }));
    expect(await screen.findByText(/Copy saved to your downloads/)).toBeInTheDocument();
  });

  it('"Not now" hides it and restarts the count', async () => {
    render(<BackupReminder saved={saved} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByTestId('backup-reminder')).not.toBeInTheDocument();
    expect(keep.restartReminder).toHaveBeenCalledOnce();
  });

  it('says so when the export fails and can be tried again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    keep.exportNow.mockRejectedValue(new Error('disk'));
    render(<BackupReminder saved={saved} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Save a copy' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not export the data');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save a copy' })).toBeEnabled());
  });

  it('on an iPhone in Safari it adds how to install the app', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
    render(<BackupReminder saved={saved} />);
    expect(await screen.findByTestId('backup-ios')).toHaveTextContent('Add to Home Screen');
  });

  it('shows nothing when no copy is due', async () => {
    keep.due = undefined;
    const done = vi.fn(saved);
    const { container } = render(<BackupReminder saved={done} />);
    await waitFor(() => expect(done).toHaveBeenCalled());
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
  });
});
