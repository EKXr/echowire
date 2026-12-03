export const TIMING = Object.freeze({
  minUnitMs: 40,
  maxUnitMs: 240,
  thresholdUnits: 2,
  // Nominal gaps are for playback. Classifier commits use decision boundaries.
  letterGapUnits: 3,
  wordGapUnits: 7,
  letterCommitUnits: 2,
  wordCommitUnits: 4.5,
  bounceMs: 20,
  minToneHz: 400,
  maxToneHz: 900,
  minPlaybackWpm: 5,
  maxPlaybackWpm: 30,
  adaptiveWindow: 24,
  adaptiveMinDots: 4,
  adaptiveStep: 0.1,
});

export const DEFAULT_SETTINGS = Object.freeze({
  mode: 'fixed',
  unitMs: 80,
  playbackWpm: 15,
  toneHz: 600,
});

export const wpmToUnit = wpm => 1200 / wpm;
export const unitToWpm = unit => 1200 / unit;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function normalizeSettings(settings) {
  const number = (key, min, max) => Number.isFinite(settings?.[key])
    ? clamp(settings[key], min, max)
    : DEFAULT_SETTINGS[key];

  return {
    mode: settings?.mode === 'adaptive' ? 'adaptive' : 'fixed',
    unitMs: number('unitMs', TIMING.minUnitMs, TIMING.maxUnitMs),
    playbackWpm: number('playbackWpm', TIMING.minPlaybackWpm, TIMING.maxPlaybackWpm),
    toneHz: number('toneHz', TIMING.minToneHz, TIMING.maxToneHz),
  };
}
