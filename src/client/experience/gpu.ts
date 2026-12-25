import { browserDeviceEnv, collectDeviceInfo } from '../diagnostics/device-info';
import { plainlyLight } from '../world/cinema-benchmark';

let known: boolean | undefined;

/** No WebGL 2, or drawn by the processor: a clip would hold up the page. Asked once per visit. */
export function softwareDrawing(): boolean {
  if (known === undefined) {
    const info = collectDeviceInfo(browserDeviceEnv());
    known = !info.webgl2 || plainlyLight(info.gpuRenderer, false);
  }
  return known;
}
