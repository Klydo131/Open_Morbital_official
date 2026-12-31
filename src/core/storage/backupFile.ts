// SPDX-License-Identifier: AGPL-3.0-or-later
// The backup file: one line that names it, the length of a list, the list
// (JSON), then every cover picture and saved file end to end. The saved files are joined and cut
// without being read into memory, which matters on a phone.
//
// A backup file is somebody's input, not ours: everything read from it is
// checked, and file types and web addresses are rebuilt rather than believed.
import type { VaultTrack, VaultPlaylist, WorkspaceFile, WorkspaceFolder } from './vaultDb';
import type { StoredPlaylist, StoredPlaylistTrack } from './db';

export type BackupData = {
  tracks: VaultTrack[];
  files: WorkspaceFile[];
  playlists: VaultPlaylist[];
  folders: WorkspaceFolder[];
  /** The playlists of the Playlists page. */
  mixes: StoredPlaylist[];
};

const MAGIC = 'open-morbital-backup 1\n';
const MAX_LIST_BYTES = 256 * 1024 * 1024;
const NOT_OURS = 'This file is not an Open Morbital backup.';
const DAMAGED = 'This backup is incomplete or damaged. Nothing was restored.';

// Only these are given back a type the browser will show. Anything else is
// kept, but as plain bytes: it can be downloaded and never runs as a page.
const DOCUMENT_TYPES = new Map([
  ['pdf', 'application/pdf'],
  ['doc', 'application/msword'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xls', 'application/vnd.ms-excel'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['ppt', 'application/vnd.ms-powerpoint'],
  ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['txt', 'text/plain'],
  ['csv', 'text/csv'],
  ['zip', 'application/zip'],
]);
const SOUND_TYPES = new Map([
  ['mp3', 'audio/mpeg'], ['wav', 'audio/wav'], ['flac', 'audio/flac'], ['m4a', 'audio/mp4'],
  ['aac', 'audio/aac'], ['ogg', 'audio/ogg'], ['opus', 'audio/ogg'], ['webm', 'audio/webm'],
]);
const extension = (name: string) => name.split('.').pop()!.toLowerCase();

/** A failure with words meant for the person restoring or saving. */
export class BackupError extends Error {}

export function packBackup({ tracks, files, mixes, ...rest }: BackupData): Blob {
  // Covers are kept out of the list, and each one once: an album shares its
  // picture, and a list holding them all can be too long for the browser.
  const covers = new Map<string, number>();
  const cover = ({ albumArt, ...item }: { albumArt?: string }) => {
    if (albumArt && !covers.has(albumArt)) covers.set(albumArt, covers.size);
    return { ...item, ...(albumArt && { art: covers.get(albumArt) }) };
  };
  const describe = <T extends { blob: Blob }>({ blob, ...item }: T) => ({ ...item, size: blob.size });
  const listed = {
    ...rest,
    tracks: tracks.map((t) => cover(describe(t))),
    files: files.map(describe),
    mixes: mixes.map((m) => ({ ...m, trackSnapshots: m.trackSnapshots?.map(cover) })),
  };
  const pictures = [...covers.keys()].map((art) => new Blob([art]));
  const list = new Blob([JSON.stringify({ ...listed, covers: pictures.map((p) => p.size) })]);
  if (list.size > MAX_LIST_BYTES) throw new BackupError('The Pod holds too many items to back up in one file.');
  const length = new DataView(new ArrayBuffer(4));
  length.setUint32(0, list.size);
  return new Blob([MAGIC, length.buffer, list, ...pictures, ...tracks.map((t) => t.blob), ...files.map((f) => f.blob)], { type: 'application/octet-stream' });
}

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null;
const objects = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter(isObject) : []);
const text = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
function picture(v: unknown): string | undefined {
  // Some taggers name the format "JPG" where a browser expects "image/jpeg".
  const art = text(v).replace(/^data:(jpe?g|png|gif|bmp|webp);/i, (_, kind: string) => `data:image/${kind.toLowerCase().replace('jpg', 'jpeg')};`);
  return /^(data:image\/|https:\/\/i\.ytimg\.com\/)/i.test(art) ? art : undefined;
}

function safeAddress(sourceType: string, address: string, origin: string): string | undefined {
  if (sourceType === 'url') return /^https:\/\//i.test(address) ? address : undefined;
  const id = sourceType === 'youtube' && /^https:\/\/www\.youtube\.com\/embed\/([\w-]{11})(\?|$)/.exec(address)?.[1];
  return id ? `https://www.youtube.com/embed/${id}?${new URLSearchParams({ enablejsapi: '1', origin, rel: '0' })}` : undefined;
}

function mixEntry(t: Loose, origin: string, art: (t: Loose) => string | undefined): StoredPlaylistTrack {
  const sourceType = t.sourceType === 'url' || t.sourceType === 'youtube' ? t.sourceType : 'local';
  return {
    id: text(t.id),
    title: text(t.title),
    artist: text(t.artist),
    album: text(t.album),
    fileName: text(t.fileName),
    sourceType,
    sourceUrl: safeAddress(sourceType, text(t.sourceUrl), origin),
    albumArt: art(t),
    duration: num(t.duration) || undefined,
    mediaKind: t.mediaKind === 'video' ? 'video' : 'audio',
    mimeType: text(t.mimeType) || undefined,
  };
}

export async function readBackup(file: Blob, origin: string): Promise<BackupData> {
  const head = MAGIC.length + 4;
  if ((await file.slice(0, MAGIC.length).text()) !== MAGIC) throw new BackupError(NOT_OURS);
  if (file.size < head) throw new BackupError(DAMAGED);
  const listBytes = new DataView(await file.slice(MAGIC.length, head).arrayBuffer()).getUint32(0);
  if (listBytes > MAX_LIST_BYTES || head + listBytes > file.size) throw new BackupError(DAMAGED);

  let list: unknown;
  try { list = JSON.parse(await file.slice(head, head + listBytes).text()); } catch { throw new BackupError(DAMAGED); }
  if (!isObject(list)) throw new BackupError(DAMAGED);

  let at = head + listBytes;
  const cut = (size: unknown, type: string): Blob => {
    if (!Number.isInteger(size) || (size as number) < 0 || at + (size as number) > file.size) throw new BackupError(DAMAGED);
    const piece = file.slice(at, at + (size as number), type);
    at += size as number;
    return piece;
  };

  const covers: (string | undefined)[] = [];
  for (const size of Array.isArray(list.covers) ? list.covers : []) covers.push(picture(await cut(size, '').text()));
  const art = (t: Loose) => (typeof t.art === 'number' ? covers[t.art] : picture(t.albumArt));

  const tracks: VaultTrack[] = objects(list.tracks).map((t) => {
    const mediaKind = t.mediaKind === 'video' ? 'video' as const : 'audio' as const;
    const mimeType = /^(audio|video)\/[\w.+-]+$/i.test(text(t.mimeType))
      ? text(t.mimeType)
      : (mediaKind === 'audio' && SOUND_TYPES.get(extension(text(t.fileName)))) || `${mediaKind}/mp4`;
    const blob = cut(t.size, mimeType);
    return {
      id: text(t.id), title: text(t.title), artist: text(t.artist), album: text(t.album), fileName: text(t.fileName),
      blob, mimeType, mediaKind, size: blob.size, addedAt: num(t.addedAt),
      albumArt: art(t), duration: num(t.duration) || undefined,
      ...(t.tagsRead === true && { tagsRead: true }),
    };
  });
  const files: WorkspaceFile[] = objects(list.files).map((f) => {
    const name = text(f.name);
    const type = DOCUMENT_TYPES.get(extension(name)) ?? 'application/octet-stream';
    const blob = cut(f.size, type);
    return { id: text(f.id), name, blob, mimeType: type, size: blob.size, addedAt: num(f.addedAt), folderId: text(f.folderId) || undefined };
  });
  if (at !== file.size) throw new BackupError(DAMAGED);

  const dates = (x: Loose) => ({ createdAt: num(x.createdAt), updatedAt: num(x.updatedAt) });
  return {
    tracks: tracks.filter((t) => t.id),
    files: files.filter((f) => f.id),
    playlists: objects(list.playlists).map((p) => ({ id: text(p.id), name: text(p.name), trackIds: strings(p.trackIds), ...dates(p) })).filter((p) => p.id),
    folders: objects(list.folders).map((f) => ({ id: text(f.id), name: text(f.name), createdAt: num(f.createdAt) })).filter((f) => f.id),
    mixes: objects(list.mixes).map((p) => ({ id: text(p.id), name: text(p.name), trackIds: strings(p.trackIds), trackSnapshots: objects(p.trackSnapshots).map((t) => mixEntry(t, origin, art)), ...dates(p) })).filter((p) => p.id),
  };
}
