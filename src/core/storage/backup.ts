// SPDX-License-Identifier: AGPL-3.0-or-later
// Saving the Pod to one file, and putting it back. Restoring only ever adds:
// nothing already saved here is replaced or removed.
import { vaultDb } from './vaultDb';
import { morbitalDb } from './db';
import { packBackup, readBackup } from './backupFile';
import Dexie from 'dexie';

/** Null when there is nothing to save. */
export async function makeBackup(): Promise<Blob | null> {
  const [tracks, files, playlists, folders, mixes] = await Promise.all([
    vaultDb.vault_tracks.toArray(),
    vaultDb.workspace_files.toArray(),
    vaultDb.vault_playlists.toArray(),
    vaultDb.workspace_folders.toArray(),
    morbitalDb.playlists.toArray(),
  ]);
  if (![tracks, files, playlists, folders, mixes].some((list) => list.length)) return null;
  return packBackup({ tracks, files, playlists, folders, mixes });
}

export type Restored = { songs: number; documents: number; playlists: number; folders: number; mixesFailed?: boolean };

const CHUNK = 1024 * 1024;
async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let at = 0; at < a.size; at += CHUNK) {
    const [x, y] = await Promise.all([a, b].map(async (blob) => new Uint8Array(await blob.slice(at, at + CHUNK).arrayBuffer())));
    if (x.some((byte, i) => byte !== y[i])) return false;
  }
  return true;
}

/** The one of these that holds the same bytes, if any. */
async function twinOf<T extends { blob: Blob }>(blob: Blob, lookalikes: T[]): Promise<T | undefined> {
  // waitFor keeps the database transaction open while the bytes are read.
  for (const other of lookalikes) if (await Dexie.waitFor(sameBytes(blob, other.blob))) return other;
  return undefined;
}

export async function restoreBackup(file: Blob): Promise<Restored> {
  const backup = await readBackup(file, window.location.origin);
  const done: Restored = { songs: 0, documents: 0, playlists: 0, folders: 0 };
  /** An id in the backup → the id the same song already has here. */
  const here = new Map<string, string>();
  const ids = (list: string[]) => [...new Set(list.map((id) => here.get(id) ?? id))];

  const { vault_tracks, workspace_files, vault_playlists, workspace_folders } = vaultDb;
  // One transaction: if the space runs out halfway, nothing is half restored.
  await vaultDb.transaction('rw', [vault_tracks, workspace_files, vault_playlists, workspace_folders], async () => {
    // Each is compared with what was here before, never with the rest of the
    // backup: two files in one backup are two files, however alike they look.
    const songs = await vault_tracks.toArray();
    const known = new Set(songs.map((t) => t.id));
    for (const track of backup.tracks) {
      if (known.has(track.id)) continue;
      const twin = await twinOf(track.blob, songs.filter((t) => t.fileName === track.fileName && t.size === track.size));
      if (twin) { here.set(track.id, twin.id); continue; }
      await vault_tracks.add(track);
      done.songs++;
    }

    const documents = await workspace_files.toArray();
    const have = new Set(documents.map((d) => d.id));
    for (const doc of backup.files) {
      if (have.has(doc.id)) continue;
      if (await twinOf(doc.blob, documents.filter((d) => d.name === doc.name && d.size === doc.size && d.folderId === doc.folderId))) continue;
      await workspace_files.add(doc);
      done.documents++;
    }

    for (const folder of backup.folders) {
      if (await workspace_folders.get(folder.id)) continue;
      await workspace_folders.add(folder);
      done.folders++;
    }

    for (const list of backup.playlists) {
      const old = await vault_playlists.get(list.id);
      const trackIds = ids([...(old?.trackIds ?? []), ...list.trackIds]);
      if (old && trackIds.length === old.trackIds.length) continue;
      await vault_playlists.put({ ...(old ?? list), trackIds });
      done.playlists++;
    }
  });

  // The other database has its own transaction; the Pod is already restored.
  try {
    for (const mix of backup.mixes) {
      if (await morbitalDb.playlists.get(mix.id)) continue;
      await morbitalDb.playlists.add({
        ...mix,
        trackIds: ids(mix.trackIds),
        trackSnapshots: mix.trackSnapshots?.map((t) => ({ ...t, id: here.get(t.id) ?? t.id })),
      });
      done.playlists++;
    }
  } catch {
    done.mixesFailed = true;
  }
  return done;
}
