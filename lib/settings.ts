import { storage } from 'wxt/utils/storage';
import { defaultSettings, normalizeSettings, type Settings } from './settings-schema';

export * from './settings-schema';

const settingsItem = storage.defineItem<Settings>('sync:settings', { fallback: defaultSettings() });

export async function loadSettings(): Promise<Settings> {
  return normalizeSettings(await settingsItem.getValue());
}

export async function saveSettings(settings: Settings): Promise<void> {
  await settingsItem.setValue(normalizeSettings(settings));
}

export function watchSettings(cb: (s: Settings) => void): () => void {
  return settingsItem.watch((v) => cb(normalizeSettings(v)));
}
