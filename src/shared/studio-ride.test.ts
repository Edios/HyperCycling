import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STUDIO_MODULES, withStudioRide } from './studio-ride';

const ride = { workout: { id: 'w$&' }, experience: { id: 'e' }, director: { scenes: [] } };

describe('withStudioRide', () => {
  it.each(STUDIO_MODULES)('still finds its place in %s', (file) => {
    const code = readFileSync(file, 'utf8');
    const out = withStudioRide(`C:\\repo\\${file.replaceAll('/', '\\')}`, code, ride)!;
    expect(out.length).toBeGreaterThan(code.length);
    if (file.endsWith('builtin.ts')) expect(out).toContain('studio: {"id":"w$&"}');
  });

  it('leaves other modules alone and says when a module has changed', () => {
    expect(withStudioRide('/repo/src/client/main.tsx', 'x', ride)).toBeUndefined();
    expect(() => withStudioRide(`/repo/${STUDIO_MODULES[0]}`, 'x', ride)).toThrow(/has changed/);
  });
});
