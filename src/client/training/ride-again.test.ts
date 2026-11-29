import { beforeEach, describe, expect, it } from 'vitest';
import {
  againRuntime,
  consumeAutostart,
  keepForAgain,
  requestAutostart,
  resetRideAgainForTests,
} from './ride-again';
import type { SessionRuntime } from './session-store';

const rt = (id: string) => ({ workout: { id } }) as unknown as SessionRuntime;

beforeEach(resetRideAgainForTests);

describe('ride again', () => {
  it('keeps the last ride for its own workout only', () => {
    expect(againRuntime('w1')).toBeUndefined();
    const r = rt('w1');
    keepForAgain(r);
    expect(againRuntime('w1')).toBe(r);
    expect(againRuntime('w2')).toBeUndefined();
  });

  it('autostart fires once, and never without a request', () => {
    expect(consumeAutostart()).toBe(false);
    requestAutostart();
    expect(consumeAutostart()).toBe(true);
    expect(consumeAutostart()).toBe(false);
  });
});
