// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// The app as a host serves it: with the headers of vercel.json as well.
const headers = Object.fromEntries((JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }).headers[0].headers.map((h) => [h.key.toLowerCase(), h.value]));
test.use({ viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => {
  await page.route('http://localhost:4319/**', async (r) => { const response = await r.fetch(); await r.fulfill({ response, headers: { ...response.headers(), ...headers } }); });
  await page.route(/^https:\/\//, (r) => (/youtube/.test(r.request().url()) ? r.fulfill({ contentType: /iframe_api/.test(r.request().url()) ? 'text/javascript' : /oembed/.test(r.request().url()) ? 'application/json' : 'text/html', body: /iframe_api/.test(r.request().url()) ? '' : /oembed/.test(r.request().url()) ? '{"title":"A video"}' : '<p>player</p>' }) : r.abort()));
});

test('YouTube and sound from the web are not blocked by our own policy', async ({ page }) => {
  const blocked: string[] = []; page.on('console', (m) => { if (/Content Security Policy|Refused to/.test(m.text())) blocked.push(m.text()); });
  await page.goto('/');
  const asked = page.waitForRequest(/youtube-nocookie\.com\/embed/);
  await page.getByPlaceholder(/paste/i).first().fill('https://www.youtube.com/watch?v=aqz-KE-bpKQ'); await page.keyboard.press('Enter');
  await asked;
  const sound = page.waitForRequest('https://example.com/song.mp3');
  await page.evaluate(() => { const a = document.createElement('audio'); a.src = 'https://example.com/song.mp3'; document.body.append(a); a.load(); });
  await sound;
  expect(blocked).toEqual([]);
});

test('a file the browser cannot play is converted here, with our own converter', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => { const w = window as unknown as { made: Blob[] }, make = URL.createObjectURL.bind(URL); w.made = []; URL.createObjectURL = (o) => { if (o instanceof Blob) w.made.push(o); return make(o); }; });
  const away: string[] = []; page.on('request', (r) => { if (!/^(blob|data):|localhost/.test(r.url())) away.push(r.url()); });
  await page.goto('/');
  await page.locator('input[type=file]').first().setInputFiles('e2e/fixtures/lossless.m4a');
  await page.keyboard.press('Space');
  // The test browser may lack AAC, so the converted file itself is looked at, not heard.
  await expect.poll(() => page.evaluate(async () => {
    const made = (window as unknown as { made: Blob[] }).made.find((b) => b.type === 'audio/mp4');
    return made ? new TextDecoder().decode((await made.arrayBuffer()).slice(4, 8)) : '';
  }), { timeout: 60_000 }).toBe('ftyp');
  expect(away).toEqual([]);
});
