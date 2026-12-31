// SPDX-License-Identifier: AGPL-3.0-or-later
import { useRef, useState } from 'react';
import { makeBackup, restoreBackup, type Restored } from '../../core/storage/backup';
import { BackupError } from '../../core/storage/backupFile';
import { useVaultStore } from '../../store/vaultStore';
import { usePlayerStore } from '../../store/playerStore';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function summary({ songs, documents, playlists, folders, mixesFailed }: Restored): string {
  const parts = [songs && count(songs, 'song'), documents && count(documents, 'document'), playlists && count(playlists, 'playlist'), folders && count(folders, 'folder')].filter(Boolean) as string[];
  const left = mixesFailed ? ' The playlists on the Playlists page could not be restored; try again.' : '';
  if (!parts.length) return mixesFailed ? left.trim() : 'Everything in this backup is already here.';
  const last = parts.pop()!;
  return `Restored ${parts.length ? `${parts.join(', ')} and ` : ''}${last}.${left}`;
}

const isFull = (error: unknown): boolean =>
  error instanceof Error && (/quota/i.test(`${error.name} ${error.message}`) || isFull((error as { inner?: unknown }).inner));

export function BackupPanel() {
  const addToast = usePlayerStore((s) => s.addToast);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function run(work: () => Promise<void>, failed: string) {
    setBusy(true);
    try { await work(); }
    catch (error) {
      console.error(error);
      addToast(error instanceof BackupError ? error.message : isFull(error) ? 'There is not enough free space. Nothing was restored.' : failed, 'error');
    }
    finally { setBusy(false); }
  }

  const save = () => run(async () => {
    const backup = await makeBackup();
    if (!backup) { addToast('There is nothing in the Pod to back up yet.', 'info'); return; }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(backup);
    link.download = `open-morbital-backup-${new Date().toLocaleDateString('en-CA')}.morbital`;
    link.click();
    // A large file takes a while to be written; the address must outlive that.
    window.setTimeout(() => URL.revokeObjectURL(link.href), 10 * 60_000);
  }, 'The backup could not be made.');

  const restore = (file: File) => run(async () => {
    const done = await restoreBackup(file);
    if (useVaultStore.getState().initialized) {
      useVaultStore.setState({ initialized: false });
      await useVaultStore.getState().init();
    }
    addToast(summary(done), done.mixesFailed ? 'error' : 'success');
  }, 'The backup could not be restored.');

  return (
    <div className="sonata-settings-section">
      <div className="sonata-settings-section__title">Backup</div>
      <div className="sonata-settings-row">
        <div>
          <div className="sonata-settings-row__label">Back up the Pod</div>
          <div className="sonata-settings-row__sub">Saved music, documents and playlists in one file. Only songs saved to the Pod are included.</div>
        </div>
        <button className="sonata-btn sonata-btn--ghost sonata-btn--sm" disabled={busy} onClick={() => void save()}>Save backup</button>
      </div>
      <div className="sonata-settings-row">
        <div>
          <div className="sonata-settings-row__label">Restore a backup</div>
          <div className="sonata-settings-row__sub">Adds what is missing. Nothing here is replaced or removed.</div>
        </div>
        <button className="sonata-btn sonata-btn--ghost sonata-btn--sm" disabled={busy} onClick={() => input.current?.click()}>Restore</button>
        {/* No "accept": phones grey out a file type they do not know. */}
        <input ref={input} type="file" hidden data-testid="restore-file" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void restore(file); }} />
      </div>
    </div>
  );
}
