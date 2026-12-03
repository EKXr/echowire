const SCAN_SETTINGS_KEY = 'echowire.scan-settings';

export const DEFAULT_SCAN_SETTINGS = Object.freeze({
  intervalMs: 1200,
  linear: false,
  tickSound: true,
  selectSound: true,
});

export function normalizeScanSettings(value) {
  const interval = value?.intervalMs;
  return {
    intervalMs: Number.isFinite(interval)
      ? Math.min(3000, Math.max(600, Math.round(interval / 100) * 100))
      : DEFAULT_SCAN_SETTINGS.intervalMs,
    linear: typeof value?.linear === 'boolean' ? value.linear : DEFAULT_SCAN_SETTINGS.linear,
    tickSound: typeof value?.tickSound === 'boolean' ? value.tickSound : DEFAULT_SCAN_SETTINGS.tickSound,
    selectSound: typeof value?.selectSound === 'boolean' ? value.selectSound : DEFAULT_SCAN_SETTINGS.selectSound,
  };
}

export function loadScanSettings() {
  try {
    return normalizeScanSettings(JSON.parse(globalThis.localStorage.getItem(SCAN_SETTINGS_KEY)));
  } catch {
    return normalizeScanSettings();
  }
}

export function saveScanSettings(settings) {
  try {
    globalThis.localStorage.setItem(SCAN_SETTINGS_KEY, JSON.stringify(normalizeScanSettings(settings)));
  } catch {
    // The current session still works when storage is unavailable.
  }
}
