import type { Page } from '@playwright/test';
import { beatSec, COUNT_CLIPS, measureOnset } from '../../src/domain/cadence-count';
import { VOICE_LINES } from '../../src/domain/coach-voice';
import { expect, test } from './fixtures';
import { rideKeysReady } from './ride-keys';
import { seedSettings } from './seed-settings';
import { startFromSetup } from './start-from-setup';
import { tinyWorld } from './tiny-world';
import { openPart } from './setup-parts';

// The spoken coach: on by default with the female voice, yet nothing is downloaded before a ride or
// the rider's own choice; kept for offline, heard in a ride. What is said when is covered by
// src/domain/coach-voice.test.ts.

const ALL_FILES = VOICE_LINES.length + COUNT_CLIPS.length;

const voiceFiles = (page: Page): string[] => {
  const urls: string[] = [];
  page.on('request', (r) => {
    const file = /\/voice\/(.+\.mp3)$/.exec(r.url())?.[1];
    if (file) urls.push(file);
  });
  return urls;
};

/**
 * The lines of this ride come first, the closing ones last of them: from here on a slow runner does
 * not miss the first line.
 */
const rideLinesAsked = (files: string[]): Promise<void> =>
  expect.poll(() => files.some((f) => f.endsWith('/finish-3.mp3')), { timeout: 30_000 }).toBe(true);

/**
 * Counts the recordings that start to play. The ride sounds are files too: they are withheld here,
 * so the ride beeps instead and only the voice is counted.
 */
async function countPlayed(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as unknown as { voicePlayed: number };
    w.voicePlayed = 0;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) =>
      typeof input === 'string' && input.includes('/sfx/')
        ? Promise.reject(new TypeError('No ride sounds in this test'))
        : realFetch(input, init);
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      w.voicePlayed++;
      start.apply(this, args);
    };
  });
  return () => page.evaluate(() => (window as unknown as { voicePlayed: number }).voicePlayed);
}

test('coach voice: on by default, the female voice first, remembered, in the app language', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const files = voiceFiles(page);
  const played = await countPlayed(page);
  await page.goto('./#/settings?section=sound');
  const card = page.getByTestId('coach-voice');
  const toggle = card.getByRole('switch', { name: 'Coach voice' });
  await expect(toggle).toBeChecked();
  await expect(card.getByRole('radio', { name: 'Female' })).toBeChecked();
  await expect(card.getByRole('radio', { name: 'Commands and tips' })).toBeChecked();
  await page.waitForLoadState('networkidle');
  expect(files).toEqual([]);
  expect(await played()).toBe(0);

  await toggle.uncheck({ force: true });
  await expect(card.getByRole('radio')).toHaveCount(0);
  await toggle.check({ force: true });
  await expect.poll(() => new Set(files).size, { timeout: 30_000 }).toBe(ALL_FILES);
  expect(files.every((f) => f.startsWith('en-f/'))).toBe(true);

  await card.getByRole('button', { name: 'Listen' }).click();
  await expect.poll(played).toBe(1);

  await card.getByRole('radio', { name: 'Male', exact: true }).check({ force: true });
  await card.getByRole('radio', { name: 'Commands', exact: true }).check({ force: true });
  await card.getByLabel('Voice volume').fill('60');
  await expect
    .poll(() => files.filter((f) => f.startsWith('en-m/')).length, { timeout: 30_000 })
    .toBe(ALL_FILES);
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/voice.png` });

  // Remembered, and served from its own cache: nothing is downloaded again.
  const before = files.length;
  await page.reload();
  await expect(card.getByRole('radio', { name: 'Male', exact: true })).toBeChecked();
  await expect(card.getByRole('radio', { name: 'Commands', exact: true })).toBeChecked();
  await expect(card.getByLabel('Voice volume')).toHaveValue('60');
  await card.getByRole('button', { name: 'Listen' }).click();
  await expect.poll(played).toBe(1);
  expect(files.length).toBe(before);
  await expect(card.getByRole('alert')).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const on of [true, false]) {
  test(`coach voice: a ride with the voice ${on ? 'on by default speaks' : 'saved off is silent and loads nothing'}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'local', 'the dev menu is in the local build');
    const files = voiceFiles(page);
    const played = await countPlayed(page);
    await seedSettings(page, info, null, {
      ...(on ? {} : { coachVoice: { on, voice: 'female', level: 'tips', volume: 1 } }),
    });
    await page.goto('./?dev#/dev');
    const row = page.getByTestId('workout-row').filter({ hasText: 'Demo mix' });
    await row.getByRole('button', { name: 'Ride', exact: true }).click();
    const screen = page.getByTestId('training-screen');
    await expect(screen).toBeVisible();
    await rideKeysReady(page);
    if (on) await rideLinesAsked(files);
    if ((await screen.getAttribute('data-status')) === 'idle') await page.keyboard.press('Space');
    await expect(screen).toHaveAttribute('data-status', 'running', { timeout: 20_000 });
    if (on) {
      await expect.poll(played, { timeout: 10_000 }).toBe(1);
    } else {
      await page.waitForTimeout(3000);
      expect(await played()).toBe(0);
      expect(files).toEqual([]);
    }
  });
}

// An Experience with a director script shows its own short texts; the voice speaks there too.
for (const { exp, text } of [
  { exp: 'pustynia-30', text: 'Easy now, find the rhythm' },
  { exp: 'neon-grid-30', text: 'The light sleeps. Start easy' },
]) {
  test(`coach voice: speaks in the directed Experience ${exp}, beside its texts`, async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await tinyWorld(page);
    const files = voiceFiles(page);
    const played = await countPlayed(page);
    await seedSettings(page, info, null, {
      coachVoice: { on: true, voice: 'female', level: 'commands', volume: 1 },
    });
    await page.goto(`./#/setup/class-${exp}?exp=${exp}`);
    await openPart(page, 'music');
    await page.getByRole('switch', { name: 'Music in this ride' }).setChecked(false);
    await startFromSetup(page);
    const screen = page.getByTestId('training-screen');
    await rideLinesAsked(files);
    expect(files[0]).toMatch(/\/start-/);
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Space');
    await expect(screen).toHaveAttribute('data-status', 'running', { timeout: 30_000 });
    await expect.poll(played, { timeout: 15_000 }).toBe(1);
    await expect(page.getByTestId('coach-live')).toHaveText(text, { timeout: 30_000 });
  });
}

// The decoded recordings on the real audio clock: when each word of the count is heard.
test('coach voice: counts in the cadence with even beats, and a pause cuts it', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'local', 'the workout is stored on the local server');
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as unknown as { short: { when: number; samples: number[] }[]; cut: number };
    w.short = [];
    w.cut = 0;
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
      const { buffer } = this;
      // Only the counted words are this short and put ahead on the clock (the ride's ticks are not).
      if (buffer && buffer.duration < 0.45 && when > this.context.currentTime) {
        const samples = [...buffer.getChannelData(0)];
        w.short.push({ when: when * buffer.sampleRate, samples });
        (this as unknown as { word: true }).word = true;
      }
      start.call(this, when, ...rest);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      if ('word' in this) w.cut++;
      stop.apply(this, args);
    };
  });
  await seedSettings(page, info, null, {
    coachVoice: { on: true, voice: 'female', level: 'tips', volume: 1 },
  });
  const block = { kind: 'steady', intensity: { effort: 4 } };
  const saved = await page.request.put('/api/workouts/count-in', {
    data: {
      id: 'count-in',
      schemaVersion: 1,
      name: 'Count in',
      tags: [],
      description: '',
      category: 'freestyle',
      source: { kind: 'user' },
      musicCues: [],
      fallbackPlaylist: [],
      blocks: [
        { ...block, id: 'a', durationSec: 20, rpm: 70 },
        { ...block, id: 'b', durationSec: 60, rpm: 90 },
      ],
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  await page.goto('./#/setup/count-in');
  await startFromSetup(page);
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Space');
  const screen = page.getByTestId('training-screen');
  await expect(screen).toHaveAttribute('data-status', 'running', { timeout: 30_000 });

  type Words = { short: { when: number; samples: number[] }[]; cut: number };
  const heard = () => page.evaluate(() => (window as unknown as Words).short.length);
  await expect.poll(heard, { timeout: 60_000 }).toBeGreaterThanOrEqual(6);
  await page.keyboard.press('Space');
  await expect(screen).toHaveAttribute('data-status', 'paused');
  const { short, cut, rate } = await page.evaluate(() => ({
    ...(window as unknown as Words),
    rate: new AudioContext().sampleRate,
  }));
  expect(cut).toBe(short.length);
  const beats = short.map((w) => w.when / rate + measureOnset(Float32Array.from(w.samples), rate));
  const gaps = beats.slice(1).map((t, i) => t - beats[i]!);
  for (const gap of gaps) expect(Math.abs(gap - beatSec(90))).toBeLessThan(0.001);
});
