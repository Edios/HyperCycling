import { describe, expect, it } from 'vitest';
import { CUE_STUDIO_DICTS } from './cue-studio-strings';

const placeholders = (s: string): string => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('Cue Studio texts', () => {
  it('Polish and English have the same keys, no empty text, the same placeholders', () => {
    const { en, pl } = CUE_STUDIO_DICTS;
    expect(Object.keys(pl).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(en)) {
      const other = pl[k as keyof typeof en];
      expect(v.trim(), k).not.toBe('');
      expect(other.trim(), k).not.toBe('');
      expect(placeholders(other), k).toBe(placeholders(v));
    }
  });
});
