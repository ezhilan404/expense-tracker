import { useState } from 'react';

import { BackupError, readBackup, type Backup } from '../data/backup';
import { pickFile } from '../phone/files';
import { useApp } from '../state/app-data';
import { BigButton, Sheet, Tap, Txt } from './kit';
import { dayLabel } from './labels';

export function useRestore() {
  const { showToast } = useApp();
  const [backup, setBackup] = useState<Backup | null>(null);
  const pick = async () => {
    try {
      const text = await pickFile();
      if (text !== null) setBackup(readBackup(text));
    } catch (e) {
      showToast({ text: e instanceof BackupError ? e.message : 'That file couldn’t be opened.' });
    }
  };
  return { backup, pick, close: () => setBackup(null) };
}

/** Shows what's in the chosen file before anything is replaced. */
export function RestoreSheet({ restore }: { restore: ReturnType<typeof useRestore> }) {
  const { settings, today, change, showToast, theme } = useApp();
  const [busy, setBusy] = useState(false);
  const { backup, close } = restore;
  if (!backup) return null;
  const count = backup.entries.filter((e) => e.deleted_at === null).length;
  const hasData = settings.startedOn !== null;

  const apply = async () => {
    setBusy(true);
    try {
      const old = hasData ? await change((s) => s.backup(today)) : null;
      const oldDate = settings.lastBackupOn;
      await change((s) => s.restore(backup));
      showToast({
        text: 'Your backup is restored',
        undo: old ? () => change(async (s) => { await s.restore(old); await s.saveSettings({ lastBackupOn: oldDate }); }) : undefined,
      });
      close();
    } catch {
      showToast({ text: 'That backup couldn’t be restored. Nothing was changed.' });
      close();
    }
    setBusy(false);
  };

  return (
    <Sheet title="Restore this backup?" onClose={close}>
      <Txt>Made {backup.madeOn === today ? 'today' : dayLabel(backup.madeOn, today)}, with {count} {count === 1 ? 'entry' : 'entries'}.</Txt>
      {hasData && <Txt color={theme.muted}>It replaces everything in the app now, including anything you logged after that day.</Txt>}
      <BigButton label={hasData ? 'Replace and restore' : 'Restore'} onPress={() => void apply()} disabled={busy} />
      <Tap onPress={close} style={{ height: 48, alignItems: 'center', justifyContent: 'center' }}><Txt color={theme.muted}>Cancel</Txt></Tap>
    </Sheet>
  );
}
