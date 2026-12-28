import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';

import type { Backup } from '../data/backup';

/** Opens the phone's share menu with the backup, so it can go to Drive, WhatsApp or anywhere else. */
export async function shareBackup(backup: Backup): Promise<void> {
  const file = new File(Paths.cache, `expense-backup-${backup.madeOn}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(backup));
  await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your backup' });
}

/** Returns the text of the file that was picked, or null if none was. */
export async function pickFile(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: '*/*' });
  return picked.canceled ? null : picked.result.text();
}
