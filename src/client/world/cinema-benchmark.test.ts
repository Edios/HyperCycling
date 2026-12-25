import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickCinema } from './cinema-benchmark';

vi.mock('../diagnostics/device-info', () => ({
  UNAVAILABLE: 'unavailable',
  browserDeviceEnv: () => ({}),
  collectDeviceInfo: () => ({ webgl2: true, gpuRenderer: 'A' }),
}));
vi.mock('./worlds', () => ({
  WORLDS: {
    desert: () =>
      Promise.resolve({
        init: () => undefined,
        resize: () => undefined,
        update: () => undefined,
        dispose: () => undefined,
      }),
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the Cinematic measurement', () => {
  it('gives no answer when the WebGL context is lost on the way', async () => {
    let frames = 0;
    const gl = { readPixels: () => undefined, isContextLost: () => frames > 40 };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as never);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames += 1;
      return setTimeout(() => cb(frames * 16), 0);
    });
    await expect(pickCinema(undefined).done).resolves.toBeUndefined();
    expect(frames).toBeLessThan(50);
  });
});
