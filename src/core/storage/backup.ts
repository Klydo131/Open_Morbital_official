// SPDX-License-Identifier: AGPL-3.0-or-later
// Saving the Pod to one file, and putting it back. Restoring only ever adds:
// nothing already saved here is replaced or removed.
import { vaultDb } from './vaultDb';
import { morbitalDb } from './db';
import { packBackup, readBackup } from './backupFile';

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

export type Restored = { songs: number; documents: number; playlists: number; skipped: number };

export async function restoreBackup(file: Blob): Promise<Restored> {
  const backup = await readBackup(file, window.location.origin);
  const done: Restored = { songs: 0, documents: 0, playlists: 0, skipped: backup.skipped };
  /** An id in the backup → the id the same song already has here. */
  const here = new Map<string, string>();
  const same = (t: { fileName: string; size: number }) => `${t.size}:${t.fileName}`;
  const ids = (list: string[]) => [...new Set(list.map((id) => here.get(id) ?? id))];

  const { vault_tracks, workspace_files, vault_playlists, workspace_folders } = vaultDb;
  // One transaction: if the space runs out halfway, nothing is half restored.
  await vaultDb.transaction('rw', [vault_tracks, workspace_files, vault_playlists, workspace_folders], async () => {
    const songs = await vault_tracks.toArray();
    const known = new Set(songs.map((t) => t.id));
    const bySame = new Map(songs.map((t) => [same(t), t.id]));
    for (const track of backup.tracks) {
      if (known.has(track.id)) continue;
      const twin = bySame.get(same(track));
      if (twin) { here.set(track.id, twin); continue; }
      await vault_tracks.add(track);
      known.add(track.id);
      bySame.set(same(track), track.id);
      done.songs++;
    }

    const documents = await workspace_files.toArray();
    const have = new Set(documents.flatMap((d) => [d.id, `${d.size}:${d.name}`]));
    for (const doc of backup.files) {
      if (have.has(doc.id) || have.has(`${doc.size}:${doc.name}`)) continue;
      await workspace_files.add(doc);
      have.add(doc.id).add(`${doc.size}:${doc.name}`);
      done.documents++;
    }

    for (const folder of backup.folders) if (!(await workspace_folders.get(folder.id))) await workspace_folders.add(folder);

    for (const list of backup.playlists) {
      const old = await vault_playlists.get(list.id);
      const trackIds = ids([...(old?.trackIds ?? []), ...list.trackIds]);
      if (old && trackIds.length === old.trackIds.length) continue;
      await vault_playlists.put({ ...(old ?? list), trackIds });
      done.playlists++;
    }
  });

  for (const mix of backup.mixes) {
    if (await morbitalDb.playlists.get(mix.id)) continue;
    await morbitalDb.playlists.add({
      ...mix,
      trackIds: ids(mix.trackIds),
      trackSnapshots: mix.trackSnapshots?.map((t) => ({ ...t, id: here.get(t.id) ?? t.id })),
    });
    done.playlists++;
  }
  return done;
}
