// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect, type Page } from '@playwright/test';
import { wav } from './files';

test.use({ viewport: { width: 1280, height: 800 } });

type Seen = { handlers: Record<string, ((d: object) => void) | null>; position?: MediaPositionState };
const seen = () => (window as unknown as { seen: Seen }).seen.position;
// The lock screen itself cannot be driven, so what the app tells it is kept here.
const listen = () => {
  const s: Seen = { handlers: {} };
  (window as unknown as { seen: Seen }).seen = s;
  navigator.mediaSession.setActionHandler = (action, handler) => { s.handlers[action] = handler as never; };
  const real = navigator.mediaSession.setPositionState.bind(navigator.mediaSession);
  navigator.mediaSession.setPositionState = (state) => { real(state); s.position = state; };
};
const audio = <T,>(page: Page, read: (a: HTMLAudioElement) => T) => page.locator('audio').first().evaluate(read);
const press = (page: Page, action: string, details = {}) => page.evaluate(([a, d]) => (window as unknown as { seen: Seen }).seen.handlers[a as string]!(d as object), [action, details] as const);

async function play(page: Page, seconds = 60) {
  await page.goto('/vault');
  await page.locator('.vault-music input[type=file]').setInputFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: wav(seconds) });
  await page.locator('.vault-track-row__play').click();
  await expect.poll(() => audio(page, (a) => a.currentTime)).toBeGreaterThan(0);
}

test('the lock screen can show where a song is, and move within it', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(listen);
  await play(page);
  await expect.poll(() => page.evaluate(seen).then((p) => p?.duration)).toBe(60);
  await press(page, 'seekto', { seekTime: 30 });
  await expect.poll(() => audio(page, (a) => a.currentTime)).toBeGreaterThanOrEqual(30);
  await expect.poll(() => page.evaluate(seen).then((p) => p!.position)).toBeGreaterThanOrEqual(30);
  await press(page, 'seekbackward');
  await expect.poll(() => audio(page, (a) => a.currentTime)).toBeLessThan(25);
  await press(page, 'seekforward', { seekOffset: 1000 });
  await expect.poll(() => page.evaluate(seen).then((p) => p!.position! <= p!.duration!)).toBe(true);
  expect(errors).toEqual([]);
});

test('play never pauses, and pause never plays', async ({ page }) => {
  await page.addInitScript(listen);
  await play(page);
  await press(page, 'play'); await press(page, 'play');
  expect(await audio(page, (a) => a.paused)).toBe(false);
  await press(page, 'pause');
  await expect.poll(() => audio(page, (a) => a.paused)).toBe(true);
  await press(page, 'pause');
  await page.waitForTimeout(300);
  expect(await audio(page, (a) => a.paused)).toBe(true);
  await press(page, 'play');
  await expect.poll(() => audio(page, (a) => a.paused)).toBe(false);
});

test('an iPhone keeps its next and previous buttons', async ({ browser }) => {
  // There, asking for ten-second skips takes the next and previous buttons away.
  const context = await browser.newContext({ baseURL: 'http://localhost:4319', serviceWorkers: 'block', viewport: { width: 1280, height: 800 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await context.newPage();
  await page.addInitScript(listen);
  await play(page);
  const handlers = await page.evaluate(() => Object.entries((window as unknown as { seen: Seen }).seen.handlers).filter(([, h]) => h).map(([a]) => a).sort());
  expect(handlers).toEqual(['nexttrack', 'pause', 'play', 'previoustrack', 'seekto']);
});

test('when the only song ends, play starts it again', async ({ page }) => {
  await page.addInitScript(listen);
  await play(page, 2);
  await expect.poll(() => audio(page, (a) => a.ended), { timeout: 8_000 }).toBe(true);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => navigator.mediaSession.playbackState)).toBe('paused');
  expect(await page.evaluate(seen).then((p) => p?.duration)).toBe(2);
  await press(page, 'play');
  await expect.poll(() => audio(page, (a) => !a.paused)).toBe(true);
});
