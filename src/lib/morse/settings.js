import { normalizeSettings } from './config.js';

const SETTINGS_KEY = 'echowire.settings';

export function loadSettings() {
  try {
    return normalizeSettings(JSON.parse(globalThis.localStorage.getItem(SETTINGS_KEY)));
  } catch {
    return normalizeSettings();
  }
}

export function saveSettings(settings) {
  try {
    globalThis.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // The current session still works when storage is unavailable.
  }
}
