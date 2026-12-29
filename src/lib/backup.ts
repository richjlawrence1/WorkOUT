// Export and restore of everything the app stores, as one JSON file.
// Progress photos are image files on the device and are not included.
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { useStore } from '../store';
import { dayKey } from './dates';

const MARK = 'workout-backup';

export type BackupResult = { ok: true; message: string } | { ok: false; message: string };

export function snapshot(): string {
  const { hydrated, active, ...state } = useStore.getState();
  // Functions drop out in JSON; photo references point at files that won't exist elsewhere.
  return JSON.stringify({ kind: MARK, version: 1, exportedAt: new Date().toISOString(), state: { ...state, photos: [] } });
}

export async function exportBackup(): Promise<BackupResult> {
  try {
    const json = snapshot();
    const name = `workout-backup-${dayKey()}.json`;
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      a.download = name;
      a.click();
      return { ok: true, message: 'Backup downloaded.' };
    }
    const file = new File(Paths.cache, name);
    if (file.exists) file.delete();
    file.create();
    await file.write(json);
    if (!(await Sharing.isAvailableAsync())) return { ok: false, message: 'Sharing is not available on this device.' };
    await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your backup', UTI: 'public.json' });
    return { ok: true, message: 'Backup created. Choose "Save to Files" to keep it.' };
  } catch {
    return { ok: false, message: "Couldn't create the backup. Please try again." };
  }
}

/** Validates the file before anything is replaced. Returns the state to restore, or an error. */
export function parseBackup(text: string): { state: Record<string, unknown> } | { error: string } {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "That file isn't a WorkOUT backup." };
  }
  const st = data?.state;
  if (data?.kind !== MARK || !st || typeof st !== 'object' || !st.profile || !Array.isArray(st.sessions) || !Array.isArray(st.weights)) {
    return { error: "That file isn't a WorkOUT backup." };
  }
  return { state: st };
}

export async function pickBackup(): Promise<{ state: Record<string, unknown>; summary: string } | { error: string } | null> {
  try {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'public.json', '*/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets?.[0]) return null;
    const uri = res.assets[0].uri;
    const text = Platform.OS === 'web' ? await (await fetch(uri)).text() : await new File(uri).text();
    const parsed = parseBackup(text);
    if ('error' in parsed) return parsed;
    const s = parsed.state as any;
    return { state: parsed.state, summary: `${s.sessions.length} sessions, ${s.weights.length} weigh-ins, ${Object.keys(s.diary ?? {}).length} days of food` };
  } catch {
    return { error: "Couldn't read that file." };
  }
}
