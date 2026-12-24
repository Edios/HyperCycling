// Must stay first: test mode moves localStorage to the demo profile before anything reads it.
import { isTestMode } from './testmode/install';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { loadSettings } from './data/useSettings';
import { applyLaunchRule } from './home/launch';
import { completeSpotifyCallbackOnLoad, settingsSpotifyStore } from './music/spotify';
import { startAutoUpdate } from './pwa/auto-update';
import { listenForInstallPrompt, registerServiceWorker } from './pwa/pwa-store';
import './theme/tokens.css';
import './theme/fonts.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

async function bootstrap(container: HTMLElement): Promise<void> {
  // Installable app: the install prompt is caught before the first render; the service worker
  // (production builds) caches the app for offline rides and never touches the rider's data.
  listenForInstallPrompt();
  registerServiceWorker(startAutoUpdate);
  // Returning from the Spotify consent page: finish the login before anything reads settings.
  const query = new URLSearchParams(location.search);
  if (query.has('code') || query.has('error')) {
    try {
      await loadSettings();
      await completeSpotifyCallbackOnLoad(settingsSpotifyStore);
    } catch {
      // The app must still start; the settings screen shows the Spotify state.
    }
  }
  // Opens on Start, or on the last tab when the app was in use under 30 minutes ago.
  try {
    applyLaunchRule(location, history, localStorage, Date.now());
  } catch {
    // No storage: Start.
  }
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

async function start(container: HTMLElement): Promise<void> {
  // Bluetooth test hook for Playwright, installed before the first render so a fake device is
  // in place before any screen reads navigator.bluetooth. The branch and its chunk are removed
  // from other builds.
  if (import.meta.env.VITE_E2E === '1') {
    try {
      (await import('./devices/e2e-hook')).installBleTestHook();
    } catch (err) {
      console.warn('Bluetooth test hook failed', err);
    }
  }
  // Test mode (opt-in per device): simulated devices and the ×10 ride clock, before the first
  // render. Its chunk is only loaded on a device that switched test mode on.
  if (isTestMode()) {
    try {
      (await import('./testmode/boot')).bootTestMode();
    } catch (err) {
      console.warn('Test mode failed to start', err);
    }
  }
  await bootstrap(container);
}

void start(root);
