import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const clearAllData = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../data/clear-all', () => ({ clearAllData }));
vi.mock('../data/repositories', () => ({ getRepositories: () => Promise.resolve({}) }));

import { ClearAllData, WIPE_FAILED_KEY } from './ClearAllData';

const onExport = vi.fn(() => Promise.resolve());
const reload = vi.fn();

const click = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  render(
    <ClearAllData onExport={onExport} exportFailed={false} serverBackup={false} reload={reload} />,
  );
});

describe('ClearAllData', () => {
  it('names what is lost and offers the export first, without deleting', () => {
    click('Clear all data');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('ride history and ride recordings');
    expect(dialog).toHaveTextContent('plan progress');
    expect(dialog).toHaveTextContent('does not include ride recordings');
    expect(dialog).toHaveTextContent('Close other tabs');
    click('Export data first');
    expect(onExport).toHaveBeenCalledTimes(1);
    expect(clearAllData).not.toHaveBeenCalled();
  });

  it('never deletes when either step is cancelled', () => {
    click('Clear all data');
    click('Cancel');
    click('Clear all data');
    fireEvent.keyDown(document, { key: 'Escape' });
    click('Clear all data');
    click('Continue');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    click('Cancel');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(clearAllData).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('deletes only after the second confirmation', async () => {
    click('Clear all data');
    click('Continue');
    expect(clearAllData).not.toHaveBeenCalled();
    click('Delete everything');
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(clearAllData).toHaveBeenCalledTimes(1);
  });

  it('reloads after a failure too, and says so after the reload', async () => {
    clearAllData.mockRejectedValueOnce(new Error('nope'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    click('Clear all data');
    click('Continue');
    click('Delete everything');
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(WIPE_FAILED_KEY)).toBe('1');

    cleanup();
    render(
      <ClearAllData
        onExport={onExport}
        exportFailed={false}
        serverBackup={false}
        reload={reload}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Could not clear all the data.');
    expect(sessionStorage.getItem(WIPE_FAILED_KEY)).toBeNull();
  });
});
