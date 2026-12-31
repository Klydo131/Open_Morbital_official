// SPDX-License-Identifier: AGPL-3.0-or-later
import { test, expect, type Page } from '@playwright/test';
import { taggedMp3, wav } from './files';
import { packBackup } from '../src/core/storage/backupFile';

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

const names = (page: Page) => page.locator('.vault-track-row').first();

test('a song saved straight to the Pod shows its own name, artist and cover', async ({ page }) => {
  await page.goto('/vault');
  await page.locator('.vault-music input[type=file]').setInputFiles({ name: '01-track.mp3', mimeType: 'audio/mpeg', buffer: taggedMp3('Slow River', 'The Ferrymen', 'Crossings') });
  await expect(names(page).locator('.vault-track-row__title')).toHaveText('Slow River');
  await expect(names(page).locator('.vault-track-row__meta')).toContainText('The Ferrymen');
  await page.locator('.vault-track-row__play').click();
  await page.getByRole('link', { name: 'Library' }).click();
  await expect(page.locator('.sonata-track-card img')).toHaveAttribute('src', /^data:image\/png/);
});

test('a song saved before, without its names, is put right', async ({ page }) => {
  await page.goto('/vault');
  await expect(page.getByRole('heading', { name: 'Pod' })).toBeVisible();
  // A record as the app used to write it.
  await page.evaluate((bytes) => new Promise<void>((done, fail) => {
    const open = indexedDB.open('sonata-vault');
    open.onsuccess = () => {
      const blob = new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' });
      const t = open.result.transaction('vault_tracks', 'readwrite');
      t.objectStore('vault_tracks').put({ id: 'old', title: '01-track', artist: 'Local file', album: 'Unknown Album', fileName: '01-track.mp3', blob, mimeType: 'audio/mpeg', mediaKind: 'audio', size: blob.size, addedAt: 1 });
      t.oncomplete = () => { open.result.close(); done(); };
      t.onerror = () => fail(t.error);
    };
  }), [...taggedMp3('Slow River', 'The Ferrymen', 'Crossings')]);
  await page.reload();
  await expect(names(page).locator('.vault-track-row__title')).toHaveText('Slow River');
  await expect(names(page).locator('.vault-track-row__meta')).toContainText('The Ferrymen');
});

const file = async (backup: Blob) => ({ name: 'b.morbital', mimeType: 'application/octet-stream', buffer: Buffer.from(await backup.arrayBuffer()) });
const note = (id: string, words: string, folderId?: string) => ({ id, name: 'notes.txt', blob: new Blob([words]), mimeType: 'text/plain', size: words.length, addedAt: 1, folderId });

test('two documents that only look alike are both restored, and empty folders count', async ({ page }) => {
  await page.goto('/settings');
  const folders = [{ id: 'f1', name: 'One', createdAt: 1 }];
  await page.getByTestId('restore-file').setInputFiles(await file(packBackup({ tracks: [], playlists: [], mixes: [], folders, files: [] })));
  await expect(page.getByText('Restored 1 folder.')).toBeVisible();
  await page.getByTestId('restore-file').setInputFiles(await file(packBackup({ tracks: [], playlists: [], mixes: [], folders, files: [note('a', 'aaaa'), note('b', 'bbbb')] })));
  await expect(page.getByText('Restored 2 documents.')).toBeVisible();
  // The same words under a new id are the same document; other words are not.
  await page.getByTestId('restore-file').setInputFiles(await file(packBackup({ tracks: [], playlists: [], mixes: [], folders, files: [note('c', 'aaaa'), note('d', 'cccc')] })));
  await expect(page.getByText('Restored 1 document.')).toBeVisible();
});

test('clearing all data asks first, and then removes the saved music too', async ({ page }) => {
  await addMusic(page);
  await page.getByRole('link', { name: 'Settings' }).click();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await page.goto('/vault');
  await expect(page.locator('.vault-track-row')).toHaveCount(1);

  await page.getByRole('link', { name: 'Settings' }).click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByText('All local data cleared')).toBeVisible();
  await page.goto('/vault');
  await expect(page.getByRole('button', { name: 'All Tracks (0)' })).toBeVisible();
});

test('settings say where the source and licences are', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('link', { name: 'Source code and licences' })).toHaveAttribute('href', 'https://github.com/Klydo131/Open_Morbital_official');
  await expect(page.getByText('Google Fonts')).toHaveCount(0);
});
