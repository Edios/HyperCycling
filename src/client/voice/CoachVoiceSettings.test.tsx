import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('../data/repositories', () => ({
  getRepositories: () =>
    Promise.resolve({
      settings: {
        get: () => Promise.resolve({ coachVoice: { on: false } }),
        put: () => Promise.resolve(),
      },
    }),
}));
vi.mock('./files', async (original) => ({
  ...(await original<typeof import('./files')>()),
  dropOldVoiceCaches: () => Promise.resolve(),
  loadPack: () => Promise.resolve(),
}));

import { CoachVoiceSettings } from './CoachVoiceSettings';

it('turning the voice on wakes its audio inside the press, for an iPhone in a ride', async () => {
  const resume = vi.fn(() => Promise.resolve());
  const made = vi.fn();
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'suspended';
      resume = resume;
      constructor() {
        made();
      }
    },
  );
  try {
    render(<CoachVoiceSettings />);
    const toggle = screen.getByRole('switch');
    await vi.waitFor(() => expect(toggle).not.toBeChecked());
    expect(made).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    // Synchronously: after an await the browser would no longer count it as a press.
    expect(resume).toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
