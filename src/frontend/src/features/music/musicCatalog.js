export const DEFAULT_MOOD_LEVEL = 3;
export const LUMI_MOOD_DURATION_MS = 5 * 60 * 1000;

export const MOOD_TRACKS = Object.freeze([
  Object.freeze({
    level: 1,
    id: 'mood-1',
    title: 'Heartbreaking',
    artist: 'Kevin MacLeod',
    moodLabel: 'Heavy',
    barSpeed: '1.8s',
    src: '/audio/mood-1.mp3',
  }),
  Object.freeze({
    level: 2,
    id: 'mood-2',
    title: 'Blue Paint',
    artist: 'Kevin MacLeod',
    moodLabel: 'Wistful',
    barSpeed: '1.45s',
    src: '/audio/mood-2.mp3',
  }),
  Object.freeze({
    level: 3,
    id: 'mood-3',
    title: 'Morning',
    artist: 'Kevin MacLeod',
    moodLabel: 'Calm',
    barSpeed: '1.15s',
    src: '/audio/mood-3.mp3',
  }),
  Object.freeze({
    level: 4,
    id: 'mood-4',
    title: 'Easy Lemon',
    artist: 'Kevin MacLeod',
    moodLabel: 'Warm',
    barSpeed: '0.9s',
    src: '/audio/mood-4.mp3',
  }),
  Object.freeze({
    level: 5,
    id: 'mood-5',
    title: 'Carefree',
    artist: 'Kevin MacLeod',
    moodLabel: 'Joyful',
    barSpeed: '0.72s',
    src: '/audio/mood-5.mp3',
  }),
]);

export function normalizeMoodLevel(level) {
  const numeric = Number(level);
  if (!Number.isInteger(numeric) || numeric < 1 || numeric > 5) return DEFAULT_MOOD_LEVEL;
  return numeric;
}

export function getMoodTrack(level) {
  const normalized = normalizeMoodLevel(level);
  return MOOD_TRACKS[normalized - 1] || MOOD_TRACKS[DEFAULT_MOOD_LEVEL - 1];
}
