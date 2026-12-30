// SPDX-License-Identifier: AGPL-3.0-or-later
import { test as base, expect, type Page } from '@playwright/test';

/** A string that is always sounding, in place of the microphone. */
const test = base.extend<{ strange: string[] }>({
  strange: [async ({ page }, use) => {
    const bad: string[] = [];
    page.on('request', (r) => { if (!/^(blob|data):|\/\/localhost/.test(r.url())) bad.push(r.url()); });
    page.on('pageerror', (e) => bad.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('sonata-mobile-tutorial-complete', 'yes');
      const w = window as unknown as { hz: number; mics: MediaStreamTrack[] };
      w.hz = 0; w.mics = [];
      navigator.mediaDevices.getUserMedia = async () => {
        const c = new AudioContext(), out = c.createMediaStreamDestination(), g = c.createGain(); g.gain.value = 0; g.connect(out);
        const o = [1, 2, 3, 4].map((k) => { const x = c.createOscillator(), v = c.createGain(); v.gain.value = [0.1, 1, 0.6, 0.3][k - 1]; x.connect(v).connect(g); x.start(); return x; });
        setInterval(() => { g.gain.value = w.hz ? 0.15 : 0; if (w.hz) o.forEach((x, k) => { x.frequency.value = w.hz * (k + 1); }); }, 20);
        w.mics.push(...out.stream.getTracks());
        return out.stream;
      };
    });
    await use(bad);
    expect(bad, 'nothing is fetched from elsewhere, and nothing breaks').toEqual([]);
  }, { auto: true }],
});
const sound = (page: Page, hz: number) => page.evaluate((v) => { (window as unknown as { hz: number }).hz = v; }, hz);
const micOn = (page: Page) => page.evaluate(() => (window as unknown as { mics: MediaStreamTrack[] }).mics.some((t) => t.readyState === 'live'));
const words = (page: Page) => page.locator('.mb-tuner__words'), off = async (page: Page) => Number(await page.locator('.mb-tuner__dial').getAttribute('data-cents'));
async function open(page: Page) {
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) { await menu.click(); await page.locator('.sonata-mobile-menu').getByRole('button', { name: 'Tuner' }).click(); } else await page.getByRole('link', { name: 'Tuner' }).click();
  await expect(page.getByRole('heading', { name: 'Tuner' })).toBeVisible();
}

test('says which string it is, which way to turn, and when it is right', async ({ page }) => {
  await open(page);
  expect(await micOn(page), 'the microphone waits for Start').toBe(false);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await expect(words(page)).toHaveText('Play one string');
  await sound(page, 110 * 2 ** (-40 / 1200));
  await expect(page.locator('.mb-tuner__note')).toHaveText('A2');
  await expect(words(page)).toHaveText('Tighten');
  await expect.poll(() => off(page)).toBeCloseTo(-40, 0);
  await sound(page, 110 * 2 ** (12 / 1200));
  await expect(words(page)).toHaveText('Loosen a little');
  await expect(page.getByRole('status').first()).toHaveText('String 5, A. Loosen a little'); // for a screen reader
  await sound(page, 110);
  await expect(words(page)).toHaveText('In tune');
  await expect(page.getByRole('button', { name: /String 5, A, tuned/ })).toBeVisible();
  await sound(page, 0);
  await expect(words(page)).toHaveText('Play one string', { timeout: 5_000 });
});

test('one chosen string is kept to, with a warning before it breaks', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /String 6, E/ }).click();
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await sound(page, 110);
  await expect(words(page)).toHaveText('Much too high. Loosen it now');
  await expect(page.locator('.mb-tuner__note')).toHaveText('E2');
});

test('the microphone goes off with Stop, when the app is hidden, and when the tuner is left', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await expect.poll(() => micOn(page)).toBe(true);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect.poll(() => micOn(page)).toBe(false);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await expect.poll(() => micOn(page)).toBe(true);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await expect.poll(() => micOn(page)).toBe(false);
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); });
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await expect.poll(() => micOn(page)).toBe(true);
  await page.locator('.sonata-mobile-tabs').getByRole('button', { name: 'Library' }).click();
  await expect.poll(() => micOn(page)).toBe(false);
});

test('hiding the app while the question is open never leaves a microphone on', async ({ page }) => {
  await page.addInitScript(() => {
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), w = window as unknown as { allow: () => void }; let open: (() => void)[] = [];
    navigator.mediaDevices.getUserMedia = async (c) => { await new Promise<void>((r) => open.push(r)); return ask(c); };
    w.allow = () => { open.forEach((r) => r()); open = []; };
  });
  const seen = (v: string) => page.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { value: x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await seen('hidden'); await seen('visible');
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await page.evaluate(() => (window as unknown as { allow: () => void }).allow());
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  const live = () => page.evaluate(() => (window as unknown as { mics: MediaStreamTrack[] }).mics.filter((t) => t.readyState === 'live').length);
  expect(await live()).toBe(1);
  await page.getByRole('button', { name: 'Stop' }).click();
  expect(await live()).toBe(0);
});

test('two strings ringing together never get advice that could break one', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await sound(page, 36.7); // what A and D together sound like
  await expect(words(page)).toHaveText('Play one string alone, or choose it below');
});

test('the words are calm at the edge', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await sound(page, 110);
  await expect(words(page)).toHaveText('In tune');
  await page.evaluate(() => { const w = window as unknown as { hz: number; said: string[] }, el = document.querySelector('.mb-tuner__words')!; w.said = []; new MutationObserver(() => w.said.push(el.textContent!)).observe(el, { subtree: true, childList: true, characterData: true }); let up = false; setInterval(() => { up = !up; w.hz = 110 * 2 ** ((up ? 3.6 : 2.4) / 1200); }, 150); });
  await page.waitForTimeout(2_000);
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([]);
});

test('a string that slipped is no longer ticked', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await sound(page, 110);
  await expect(page.getByRole('button', { name: /String 5, A, tuned/ })).toBeVisible();
  await sound(page, 110 * 2 ** (40 / 1200));
  await expect(page.getByRole('button', { name: /String 5, A, tuned/ })).toHaveCount(0);
});

test('works by keyboard, and stays open when the phone is turned', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole('heading', { name: 'Tuner' })).toBeVisible();
  await expect.poll(() => micOn(page)).toBe(false);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: 'Tuner' })).toBeVisible();
});

test('a blocked microphone is explained', async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await open(page);
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await expect(page.getByRole('alert')).toContainText('Allow it for this site');
  await expect(page.getByRole('button', { name: 'Start tuning' })).toBeEnabled();
});

test('the instrument and the concert pitch are remembered', async ({ page }) => {
  await open(page);
  await page.getByLabel('Instrument').selectOption('banduria');
  await expect(page.getByRole('group', { name: 'Strings' }).getByRole('button')).toHaveText(['F♯', 'B', 'E', 'A', 'D', 'G']);
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Raise the concert pitch' }).click();
  await open(page);
  await expect(page.getByLabel('Instrument')).toHaveValue('banduria');
  await expect(page.getByText('A = 442 Hz')).toBeVisible();
  await page.getByRole('button', { name: 'Start tuning' }).click();
  await sound(page, 442);
  await expect(words(page)).toHaveText('In tune');
});

for (const [name, width, height] of [['small phone', 320, 568], ['folded phone', 280, 653], ['phone on its side', 740, 360], ['tablet', 820, 1180], ['desktop', 1280, 800]] as const) test.describe(name, () => {
  test.use({ viewport: { width, height } });
  test(`${name}: everything fits and can be touched`, async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Start tuning' }).click();
    await sound(page, 146.83);
    await expect(page.locator('.mb-tuner__note')).toHaveText('D3');
    for (const b of await page.locator('.mb-tuner button, .mb-tuner select').all()) {
      const r = (await b.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(width + 0.5);
      expect(r.height, await b.textContent() ?? '').toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(36);
    }
    await expect(words(page)).toBeInViewport(); // seen without scrolling, with the hands on the guitar
  });
});
