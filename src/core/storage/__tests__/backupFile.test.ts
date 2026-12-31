// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { packBackup, readBackup, type BackupData } from '../backupFile';

const ORIGIN = 'https://new.example';
const song = (patch = {}) => ({ id: 's1', title: 'Song', artist: 'Band', album: 'Record', fileName: 'song.mp3', blob: new Blob(['la la la']), mimeType: 'audio/mpeg', mediaKind: 'audio' as const, size: 8, addedAt: 5, albumArt: 'data:image/png;base64,AAAA', ...patch });
const doc = (patch = {}) => ({ id: 'd1', name: 'notes.txt', blob: new Blob(['words'], { type: 'text/plain' }), mimeType: 'text/plain', size: 5, addedAt: 6, ...patch });
const data = (patch: Partial<BackupData> = {}): BackupData => ({ tracks: [song()], files: [doc()], playlists: [{ id: 'p1', name: 'Mix', trackIds: ['s1'], createdAt: 1, updatedAt: 2 }], folders: [{ id: 'f1', name: 'Papers', createdAt: 3 }], mixes: [], ...patch });
const entry = (sourceType: 'url' | 'youtube', sourceUrl: string) => ({ id: 'x', title: 't', artist: 'a', album: 'b', fileName: 'f', sourceType, sourceUrl });
const mix = (...trackSnapshots: ReturnType<typeof entry>[]) => [{ id: 'm1', name: 'Mix', trackIds: trackSnapshots.map((t) => t.id), trackSnapshots, createdAt: 1, updatedAt: 1 }];

describe('a backup file', () => {
  it('gives back everything that was put in, byte for byte', async () => {
    const back = await readBackup(packBackup(data()), ORIGIN);
    expect(back.tracks[0]).toMatchObject({ id: 's1', title: 'Song', artist: 'Band', album: 'Record', albumArt: 'data:image/png;base64,AAAA', mimeType: 'audio/mpeg', size: 8 });
    expect(await back.tracks[0].blob.text()).toBe('la la la');
    expect(await back.files[0].blob.text()).toBe('words');
    expect(back.playlists).toEqual(data().playlists);
    expect(back.folders).toEqual(data().folders);
  });

  it('is refused when it is something else, or cut short', async () => {
    await expect(readBackup(new Blob(['just some text']), ORIGIN)).rejects.toThrow('not an Open Morbital backup');
    const whole = packBackup(data());
    await expect(readBackup(whole.slice(0, whole.size - 1), ORIGIN)).rejects.toThrow('incomplete or damaged');
    await expect(readBackup(whole.slice(0, 40), ORIGIN)).rejects.toThrow('incomplete or damaged');
  });

  it('brings back every document, and none of them can run as a page', async () => {
    const names = ['page.html', 'photo.png', 'readme.md', 'a.constructor', 'b.__proto__', 'notes.txt'];
    const back = await readBackup(packBackup(data({ files: names.map((name, i) => doc({ id: `d${i}`, name, mimeType: 'text/html' })) })), ORIGIN);
    expect(back.files.map((f) => f.name)).toEqual(names);
    expect(back.files.map((f) => f.blob.type)).toEqual([...names.slice(1).map(() => 'application/octet-stream'), 'text/plain']);
    expect(await back.files[0].blob.text()).toBe('words');
  });

  it('keeps cover art as old taggers wrote it, and stores each picture once', async () => {
    const art = `data:image/png;base64,${'A'.repeat(100_000)}`;
    const many = Array.from({ length: 50 }, (_, i) => song({ id: `s${i}`, albumArt: art }));
    const file = packBackup(data({ tracks: [...many, song({ id: 'old', albumArt: 'data:JPG;base64,AAAA' })] }));
    expect(file.size).toBeLessThan(200_000);
    const back = await readBackup(file, ORIGIN);
    expect(back.tracks[49].albumArt).toBe(art);
    expect(back.tracks[50].albumArt).toBe('data:image/jpeg;base64,AAAA');
    expect(await back.tracks[50].blob.text()).toBe('la la la');
  });

  it('works out a missing audio type from the file name', async () => {
    const back = await readBackup(packBackup(data({ tracks: [song({ fileName: 'a.flac', mimeType: 'application/octet-stream' })] })), ORIGIN);
    expect(back.tracks[0].mimeType).toBe('audio/flac');
  });

  it('keeps only safe addresses, and points YouTube at this site', async () => {
    const back = await readBackup(packBackup(data({ mixes: mix(
      entry('url', 'javascript:alert(1)'),
      entry('youtube', 'https://evil.example/embed/aqz-KE-bpKQ'),
      entry('youtube', 'https://www.youtube.com/embed/aqz-KE-bpKQ?enablejsapi=1&origin=https%3A%2F%2Fold.example'),
      entry('url', 'https://example.com/a.mp3'),
    ) })), ORIGIN);
    expect(back.mixes[0].trackSnapshots!.map((t) => t.sourceUrl)).toEqual([
      undefined,
      undefined,
      'https://www.youtube.com/embed/aqz-KE-bpKQ?enablejsapi=1&origin=https%3A%2F%2Fnew.example&rel=0',
      'https://example.com/a.mp3',
    ]);
  });
});
