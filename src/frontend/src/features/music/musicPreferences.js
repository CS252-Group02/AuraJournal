export const MUSIC_PREFERENCES_KEY = 'aurajournal-music-preferences';

export const DEFAULT_MUSIC_PREFERENCES = Object.freeze({
  autoMood: true,
  volume: 0.32,
  muted: false,
  enabled: true,
});

function clampVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_MUSIC_PREFERENCES.volume;
  return Math.min(1, Math.max(0, Math.round(numeric * 100) / 100));
}

export function normalizeMusicPreferences(value) {
  const source = value && typeof value === 'object' ? value : {};
  return Object.freeze({
    autoMood: typeof source.autoMood === 'boolean' ? source.autoMood : DEFAULT_MUSIC_PREFERENCES.autoMood,
    volume: source.volume !== undefined ? clampVolume(source.volume) : DEFAULT_MUSIC_PREFERENCES.volume,
    muted: typeof source.muted === 'boolean' ? source.muted : DEFAULT_MUSIC_PREFERENCES.muted,
    enabled: typeof source.enabled === 'boolean' ? source.enabled : DEFAULT_MUSIC_PREFERENCES.enabled,
  });
}

export function readMusicPreferences() {
  try {
    const raw = globalThis.localStorage?.getItem(MUSIC_PREFERENCES_KEY);
    return normalizeMusicPreferences(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_MUSIC_PREFERENCES;
  }
}

export function writeMusicPreferences(changes) {
  const next = normalizeMusicPreferences({ ...readMusicPreferences(), ...changes });
  try {
    globalThis.localStorage?.setItem(MUSIC_PREFERENCES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
  return next;
}
