import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetTestModeForTests } from './test-mode';

vi.mock('../data/repositories', () => ({
  getRepositories: vi.fn(() => {
    throw new Error('must not be reached');
  }),
}));

describe('prepareScenario', () => {
  afterEach(() => resetTestModeForTests());

  it('refuses outside test mode, before touching any data', async () => {
    const { prepareScenario, NotInTestModeError } = await import('./launch');
    const { SCENARIOS } = await import('./scenarios');
    const { getRepositories } = await import('../data/repositories');
    await expect(prepareScenario(SCENARIOS[0]!)).rejects.toBeInstanceOf(NotInTestModeError);
    expect(getRepositories).not.toHaveBeenCalled();
  });
});
