import { expect, it, vi } from 'vitest';
import { createDeviceStore } from './device-store';
import { FakeBluetooth } from './fake-bluetooth';
import { requestControl } from '../../domain/ble/ftms';

it('a connect that settles after its timeout does not break the newer link', async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const bluetooth = new FakeBluetooth();
  const store = createDeviceStore({
    support: { supported: true, bluetooth },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
  });
  await store.connect('trainer');
  const gatt = bluetooth.devices.trainer.gatt;
  const orig = gatt.connect.bind(gatt);
  let late: (() => void) | undefined;
  let n = 0;
  gatt.connect = () =>
    n++ === 0 ? new Promise((res) => (late = () => void orig().then(res))) : orig();
  bluetooth.dropLink('trainer');
  await vi.advanceTimersByTimeAsync(1000 + 10_000 + 2000 + 50); // attempt 1 times out, 2 works
  expect(store.getState().trainer.status).toBe('connected');
  late!();
  await vi.advanceTimersByTimeAsync(100);
  let result = 'none';
  store
    .trainer()!
    .command(requestControl())
    .then(
      (r) => (result = r.result),
      (e: Error) => (result = e.name),
    );
  await vi.advanceTimersByTimeAsync(8000);
  vi.useRealTimers();
  expect(result).toBe('success');
});

it('an attempt of a replaced connection does not drop the new link when it times out', async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const bluetooth = new FakeBluetooth();
  const store = createDeviceStore({
    support: { supported: true, bluetooth },
    wakeLock: { acquire: async () => {}, release: async () => {} },
    now: () => Date.now(),
  });
  await store.connect('trainer');
  bluetooth.hangConnects('trainer', 1);
  bluetooth.dropLink('trainer');
  await vi.advanceTimersByTimeAsync(2000); // attempt 1 hangs
  // The rider picks the trainer again while the old attempt is still pending.
  await store.connect('trainer');
  await vi.advanceTimersByTimeAsync(15_000);
  vi.useRealTimers();
  expect(bluetooth.devices.trainer.gatt.connected).toBe(true);
  expect(store.getState().trainer.status).toBe('connected');
  expect(store.log.toText()).toContain('link lost');
  expect(store.log.toText().match(/link lost/g)).toHaveLength(1);
});
