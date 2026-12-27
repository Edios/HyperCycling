import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { rideKeysReady } from './ride-keys';
import { startFromSetup } from './start-from-setup';
import { openPart } from './setup-parts';

// Shared by soundtrack.spec.ts and training-hud-geometry.spec.ts: YouTube's IFrame API stub, the
// way to a ride with matched music (a visible YouTube player) and the geometry the HUD must keep
// while that player is on screen.

export const FAKE_API = `
window.__yt = { calls: [], frames: 0, hold: !!window.__ytHold, asked: false, slowMs: window.__ytSlowMs || 20 };
window.YT = {
  Player: function (el, opts) {
    window.__yt.frames++;
    var frame = document.createElement('div');
    frame.setAttribute('data-testid', 'fake-yt-player');
    frame.style.cssText = 'width:' + opts.width + 'px;height:' + opts.height + 'px;background:#1d3557;';
    el.appendChild(frame);
    var muted = false;
    var target = {
      playVideo: function () {
        window.__yt.calls.push(muted ? 'play-muted' : 'play');
        // Muted playback is always allowed; the first start with sound is refused while held.
        if (!muted && window.__yt.hold) {
          if (!window.__yt.asked || !navigator.userActivation.isActive) {
            window.__yt.asked = true;
            setTimeout(function () { opts.events.onAutoplayBlocked({ target: target }); }, 20);
            return;
          }
          window.__yt.hold = false;
        }
        setTimeout(function () { opts.events.onStateChange({ target: target, data: 1 }); }, muted ? window.__yt.slowMs : 20);
      },
      pauseVideo: function () {
        window.__yt.calls.push(muted ? 'pause-muted' : 'pause');
        setTimeout(function () { opts.events.onStateChange({ target: target, data: 2 }); }, 5);
      },
      mute: function () { muted = true; }, unMute: function () { muted = false; },
      seekTo: function (t) { window.__yt.calls.push('seek:' + t); },
      setVolume: function (v) { window.__yt.calls.push('volume:' + v); },
      destroy: function () { window.__yt.calls.push('destroy'); },
      loadVideoById: function (o) {
        window.__yt.calls.push('load:' + o.videoId + '@' + (o.startSeconds || 0));
        setTimeout(function () { opts.events.onStateChange({ target: target, data: 1 }); }, 20);
      }
    };
    window.__yt.calls.push('create:' + opts.videoId + '@' + (opts.playerVars.start || 0));
    setTimeout(function () {
      opts.events.onReady({ target: target });
      if (!opts.playerVars.autoplay) return;
      setTimeout(function () {
        if (window.__yt.hold) opts.events.onAutoplayBlocked({ target: target });
        else opts.events.onStateChange({ target: target, data: 1 });
      }, 20);
    }, 30);
    return target;
  }
};
setTimeout(function () { window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady(); }, 0);
`;

export async function stubYoutube(page: Page): Promise<void> {
  await page.route('https://www.youtube.com/iframe_api', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_API }),
  );
}

/** Match music for a workout (defaults of the wizard) and come back to its ride setup. */
export async function matchMusicInSetup(page: Page, workoutId: string): Promise<void> {
  await page.goto(`./#/setup/${workoutId}`);
  await openPart(page, 'music');
  await page.getByTestId('setup-match-music').click();
  await expect(page.getByTestId('soundtrack-wizard')).toBeVisible();
  await page.getByTestId('soundtrack-next').click();
  await page.getByTestId('soundtrack-next').click();
  await page.getByRole('button', { name: 'To the ride' }).click();
  await openPart(page, 'music');
  await expect(page.getByTestId('setup-soundtrack')).toHaveAttribute('data-state', 'ready');
}

/** From the ride setup: start, run, and wait until a YouTube song plays. */
export async function startRunningWithMusic(page: Page): Promise<void> {
  await startFromSetup(page);
  await expect(page.getByTestId('training-screen')).toBeVisible();
  await rideKeysReady(page);
  await expect(async () => {
    if ((await page.getByTestId('training-screen').getAttribute('data-status')) === 'idle')
      await page.keyboard.press('Space');
    await expect(page.getByTestId('training-screen')).toHaveAttribute('data-status', 'running', {
      timeout: 1500,
    });
  }).toPass({ timeout: 20_000 });
  // The corner label gives way to the player's own caption, so it is only attached.
  await expect(page.getByTestId('now-playing')).toBeAttached({ timeout: 20_000 });
}

/**
 * Makes sure the player is shown. A mobile device (a phone, in either orientation) shows it only
 * by the rider's word (the switch in the Sound sheet); a computer has it on already.
 */
export async function showPlayer(page: Page): Promise<void> {
  const dock = page.getByTestId('music-dock');
  if ((await dock.getAttribute('data-visible')) === 'true') return;
  // The auto-hidden bar is inert until the pointer moves: wake it and open the panel, again if the
  // bar fell asleep in between (a busy machine). The button toggles the panel, so it is pressed
  // only while the panel is closed: on a slow page a click can outlast its timeout yet still open
  // the panel, and pressing again would close it (the switch then never showed). Waking first
  // also lets such a late click land before the state is read (input is handled in order).
  const sound = page.getByRole('button', { name: 'Sound', exact: true });
  const toggle = page.getByRole('switch', { name: 'Music player' });
  await expect(async () => {
    await wakeControls(page);
    if ((await sound.getAttribute('aria-expanded')) !== 'true')
      await sound.click({ timeout: 2000 });
    await expect(toggle).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await toggle.check();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(dock).toHaveAttribute('data-visible', 'true');
}

/**
 * Everything wrong with the HUD while the music player is shown, as readable lines: the player
 * is at least 200 x 200 and on screen with a title and a 44 px hide button; no panel or control
 * lies under it; every panel is on screen, its text inside it, panels do not overlap; the control
 * buttons are round touch targets on screen.
 */
export function playerProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const TOL = 1.5;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const out: string[] = [];
    const dock = document.querySelector<HTMLElement>('[data-testid="music-dock"]');
    const frame = document.querySelector<HTMLElement>('[data-testid="music-player-frame"]');
    if (!dock || dock.getAttribute('data-visible') !== 'true') return ['the player is not shown'];
    const d = dock.getBoundingClientRect();
    const f = frame?.getBoundingClientRect();
    if (!f || f.width < 199.5 || f.height < 199.5)
      out.push(`the player is ${f?.width}x${f?.height}, YouTube asks for 200x200 at least`);
    if (d.left < -TOL || d.top < -TOL || d.right > vw + TOL || d.bottom > vh + TOL)
      out.push(`the player is outside the screen ${JSON.stringify(d)}`);
    const name = document.querySelector('[data-testid="music-player-name"]');
    if (!name?.textContent?.trim()) out.push('the player shows no title');
    const hide = document
      .querySelector('[data-testid="music-player-hide"]')
      ?.getBoundingClientRect();
    if (!hide || hide.width < 43 || hide.height < 43) out.push('the hide button is under 44 px');

    // The control bar auto-hides: a hidden one is a defect here, the caller moves the pointer.
    const bar = document.querySelector('[data-testid="controls"]');
    if (bar?.getAttribute('data-hidden') === 'true') out.push('controls bar is hidden');
    for (const b of document.querySelectorAll<HTMLElement>('[data-testid="controls"] button')) {
      const r = b.getBoundingClientRect();
      if (b.getClientRects().length === 0) continue; // dropped on purpose on a phone in portrait
      const label = b.getAttribute('aria-label') ?? '?';
      if (Math.abs(r.width - r.height) > 1) out.push(`button "${label}" is not 1:1`);
      if (r.width < 43) out.push(`button "${label}" is only ${r.width.toFixed(1)}px wide`);
      if (r.left < -TOL || r.right > vw + TOL || r.top < -TOL || r.bottom > vh + TOL)
        out.push(`button "${label}" outside the screen`);
    }

    // On a phone in portrait the overlay layouts (World) are not laid out above a band: the player
    // overlays their tiles on purpose ('over'), but never the controls or the timeline.
    const over = document.querySelector('[data-player]')?.getAttribute('data-player') === 'over';
    const panels = [
      ...document.querySelectorAll<HTMLElement>('[data-g], [data-testid="controls"]'),
    ].filter(
      (p) =>
        p.getBoundingClientRect().width > 0 &&
        !p.closest('[data-hidden]') &&
        getComputedStyle(p).visibility !== 'hidden',
    );
    const label = (p: HTMLElement): string => p.getAttribute('data-g') ?? p.dataset.testid ?? '?';
    for (const p of panels) {
      const r = p.getBoundingClientRect();
      const ox = Math.min(d.right, r.right) - Math.max(d.left, r.left);
      const oy = Math.min(d.bottom, r.bottom) - Math.max(d.top, r.top);
      const keepsClear = !over || label(p) === 'controls' || label(p) === 'P';
      if (ox > 2 && oy > 2 && keepsClear) out.push(`the player overlaps ${label(p)}`);
      // The overlay layouts in portrait with the browser's address bar showing (390 x 734) already
      // push the timeline (P) below the screen without any player: not this invariant's business.
      const knownOverflow = over && label(p) === 'P' && r.top < vh;
      if (
        !knownOverflow &&
        (r.left < -TOL || r.right > vw + TOL || r.top < -TOL || r.bottom > vh + TOL)
      )
        out.push(`panel ${label(p)} outside the screen`);
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      while ((n = walker.nextNode())) {
        const text = (n.textContent ?? '').trim();
        const el = n.parentElement;
        if (!text || !el || getComputedStyle(el).visibility === 'hidden') continue;
        if (el.closest('.sr-only, [aria-hidden="true"]')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const t = range.getBoundingClientRect();
        if (t.width === 0 || t.height === 0) continue;
        const slack = t.height * 0.2;
        if (t.left < r.left - TOL || t.right > r.right + TOL)
          out.push(`text "${text}" sticks out of panel ${label(p)} sideways`);
        if (t.top < r.top - slack || t.bottom > r.bottom + slack)
          out.push(`text "${text}" sticks out of panel ${label(p)} vertically`);
      }
    }
    for (let i = 0; i < panels.length; i += 1) {
      for (let j = i + 1; j < panels.length; j += 1) {
        const a = panels[i]!.getBoundingClientRect();
        const b = panels[j]!.getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 2 && oy > 2)
          out.push(`panels ${label(panels[i]!)} and ${label(panels[j]!)} overlap`);
      }
    }
    return out;
  });
}

/**
 * The pointer wakes the auto-hiding controls; measure right after. They hide again 3 s after the
 * last input, so a fixed pause here left a busy machine measuring a hidden bar: wait for the bar
 * itself instead (it only fades, so nothing moves once it is shown).
 */
export async function wakeControls(page: Page): Promise<void> {
  await page.mouse.move(3, 3);
  await page.mouse.move(8, 8);
  await expect(page.getByTestId('controls')).toHaveAttribute('data-hidden', 'false');
}
