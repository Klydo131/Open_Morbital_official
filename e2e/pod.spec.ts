// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect, type Page } from '@playwright/test';
import { wav } from './files';

test.use({ viewport: { width: 1280, height: 800 } });

const addMusic = async (page: Page) => {
  await page.goto('/vault');
  await page.locator('.vault-music input[type=file]').setInputFiles({ name: 'evening.wav', mimeType: 'audio/wav', buffer: wav(2) });
  await expect(page.getByText('Saved 1 file to Pod')).toBeVisible();
};

test('a backup carries songs, playlists and documents to a new browser', async ({ page, browser }) => {
  await addMusic(page);
  await page.getByPlaceholder('New playlist name…').fill('Night mix');
  await page.getByPlaceholder('New playlist name…').press('Enter');
  await page.locator('.vault-pl-select').selectOption({ label: 'Night mix' });
  await page.getByRole('button', { name: 'Workspace' }).click();
  await page.locator('.vault-workspace input[type=file]').setInputFiles({ name: 'words.txt', mimeType: 'text/plain', buffer: Buffer.from('la la') });
  await expect(page.getByText('words.txt')).toBeVisible();

  await page.goto('/settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save backup' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^open-morbital-backup-\d{4}-\d\d-\d\d\.morbital$/);
  const backup = await download.path();

  const other = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, baseURL: 'http://localhost:4319', serviceWorkers: 'block' })).newPage();
  await other.goto('/settings');
  await other.getByTestId('restore-file').setInputFiles(backup);
  await expect(other.getByText('Restored 1 song, 1 document and 1 playlist.')).toBeVisible();

  // Twice changes nothing.
  await other.getByTestId('restore-file').setInputFiles(backup);
  await expect(other.getByText('Everything in this backup is already here.')).toBeVisible();

  await other.goto('/vault');
  await expect(other.getByRole('button', { name: 'All Tracks (1)' })).toBeVisible();
  await other.getByText('Night mix (1)').click();
  await expect(other.locator('.vault-track-row__title')).toHaveText('evening');
  await other.locator('.vault-track-row__play').click();
  await expect.poll(() => other.locator('audio').first().evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0);
  await other.getByRole('button', { name: 'Workspace' }).click();
  await expect(other.getByText('words.txt')).toBeVisible();
});
