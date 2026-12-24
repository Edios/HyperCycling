import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Segment } from '../../domain/segments';
import { TRAINER_DEFAULTS } from '../../domain/settings';
import { createDeviceStore } from './device-store';
import { createErgDriver } from './erg-driver';
import { FakeBluetooth } from './fake-bluetooth';

const segment = {
  index: 0,
  startSec: 0,
  durationSec: 300,
  kind: 'steady',
  ftpPctStart: 50,
  ftpPctEnd: 50,
  effortStart: 5,
  effortEnd: 5,
  blockId: 'b0',
  rep: 1,
  reps: 1,
} as Segment;

async function ride() {
  const bluetooth = new FakeBluetooth();
  const store = createDeviceStore({
    support: { supported: true, bluetooth },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
  });
  let running = true;
  await store.connect('trainer');
  const driver = createErgDriver({
    store,
    settings: () => TRAINER_DEFAULTS,
    now: () => Date.now(),
    moment: () => ({
      segment,
      segmentIndex: 0,
      elapsedInSegSec: 10,
      running,
      finished: false,
      ftp: 200,
    }),
  });
  const sec = async (n: number, pedalling: boolean) => {
    for (let i = 0; i < n; i++) {
      if (pedalling) bluetooth.pump(Date.now());
      await vi.advanceTimersByTimeAsync(1000);
    }
  };
  return { bluetooth, store, driver, sec, run: (on: boolean) => (running = on) };
}

describe('pause and the no-data watchdog', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => vi.useRealTimers());

  it.each([5, 20])('resume after a %i s silent pause keeps the link', async (pause) => {
    const r = await ride();
    await r.sec(10, true);
    r.run(false);
    await r.sec(pause, false);
    r.run(true);
    await r.sec(2, false); // the rider clicks Resume, then starts pedalling
    await r.sec(5, true);
    expect(r.store.log.toText()).not.toContain('forcing a reconnect');
    expect(r.driver.getSnapshot().status).toBe('erg');
    r.driver.dispose();
  });

  it('control: a 20 s pause with data still flowing keeps the link', async () => {
    const r = await ride();
    await r.sec(10, true);
    r.run(false);
    await r.sec(20, true);
    r.run(true);
    await r.sec(5, true);
    expect(r.store.log.toText()).not.toContain('forcing a reconnect');
    r.driver.dispose();
  });

  it('reconnects a dead data stream although auto-pause comes before the limit', async () => {
    const r = await ride();
    await r.sec(10, true);
    await r.sec(10, false); // silent while riding: the ride screen auto-pauses at about 10 s
    r.run(false);
    await r.sec(30, false);
    expect(r.store.log.toText()).not.toContain('forcing a reconnect');
    r.run(true); // Resume; auto-pause would come again after 7 s
    await r.sec(4, false);
    expect(r.store.log.toText()).not.toContain('forcing a reconnect');
    await r.sec(3, false);
    expect(r.store.log.toText()).toContain('forcing a reconnect (no data)');
    r.driver.dispose();
  });

  it('keeps the link when data returns within a few seconds of resuming from auto-pause', async () => {
    const r = await ride();
    await r.sec(10, true);
    await r.sec(10, false);
    r.run(false);
    await r.sec(30, false);
    r.run(true);
    await r.sec(3, false);
    await r.sec(20, true);
    expect(r.store.log.toText()).not.toContain('forcing a reconnect');
    r.driver.dispose();
  });

  it('still reconnects when silent for 12 s after the resume', async () => {
    const r = await ride();
    await r.sec(10, true);
    r.run(false);
    await r.sec(20, false);
    r.run(true);
    await r.sec(10, false);
    expect(r.store.log.toText()).not.toContain('forcing a reconnect');
    await r.sec(5, false);
    expect(r.store.log.toText()).toContain('forcing a reconnect (no data)');
    r.driver.dispose();
  });
});
