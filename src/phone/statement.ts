import { requireNativeModule } from 'expo';
import { File } from 'expo-file-system';

import { readStatement, StatementError, type StatementRow, type Word } from '../rules/statement';

const reader = requireNativeModule<{ read: (uri: string, password: string) => Promise<Word[]> }>('StatementReader');

export class PasswordNeeded extends Error {}

/** Returns where the picked file is, or null if none was picked. */
export async function pickStatement(): Promise<string | null> {
  const picked = await File.pickFileAsync({ mimeTypes: 'application/pdf' });
  return picked.canceled ? null : picked.result.uri;
}

/** Reads the statement on the phone. Nothing is sent anywhere, and the password isn't kept. */
export async function openStatement(uri: string, password = ''): Promise<StatementRow[]> {
  let words: Word[];
  try {
    words = await reader.read(uri, password);
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_PASSWORD') throw new PasswordNeeded();
    throw new StatementError('That file couldn’t be opened. Choose the PDF statement from your bank.');
  }
  return readStatement(words);
}
