import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const clearAllData = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../data/clear-all', () => ({ clearAllData }));
vi.mock('../data/repositories', () => ({ getRepositories: () => Promise.resolve({}) }));

import { ClearAllData } from './ClearAllData';

const onExport = vi.fn(() => Promise.resolve());
const onCleared = vi.fn();

const click = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

beforeEach(() => {
  vi.clearAllMocks();
  render(
    <ClearAllData
      onExport={onExport}
      exportFailed={false}
      serverBackup={false}
      onCleared={onCleared}
    />,
  );
});

describe('ClearAllData', () => {
  it('names what is lost and offers the export first, without deleting', () => {
    click('Clear all data');
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('ride history and ride recordings');
    expect(dialog).toHaveTextContent('plan progress');
    expect(dialog).toHaveTextContent('does not include ride recordings');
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
    expect(onCleared).not.toHaveBeenCalled();
  });

  it('deletes only after the second confirmation', async () => {
    click('Clear all data');
    click('Continue');
    expect(clearAllData).not.toHaveBeenCalled();
    click('Delete everything');
    await waitFor(() => expect(onCleared).toHaveBeenCalledTimes(1));
    expect(clearAllData).toHaveBeenCalledTimes(1);
  });

  it('says so when clearing fails, and does not reload', async () => {
    clearAllData.mockRejectedValueOnce(new Error('nope'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    click('Clear all data');
    click('Continue');
    click('Delete everything');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not clear all the data.');
    expect(onCleared).not.toHaveBeenCalled();
  });
});
