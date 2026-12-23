import { api } from '../../lib/api.js';

export function fetchTodayMood(dateKey, { signal } = {}) {
  const query = dateKey ? `?date=${encodeURIComponent(dateKey)}` : '';
  return api(`/api/mood/today${query}`, { signal, cache: 'no-store' });
}

export function fetchEntryMood(entryId, { signal } = {}) {
  return api(`/api/entries/${encodeURIComponent(entryId)}/mood`, { signal, cache: 'no-store' });
}

export function saveEntryMood(entryId, { analyze = true, fallbackMoodLevel = null, moodLevel = null, source = null } = {}, { signal } = {}) {
  const body = { analyze: Boolean(analyze) };
  if (Number.isInteger(fallbackMoodLevel) && fallbackMoodLevel >= 1 && fallbackMoodLevel <= 5) {
    body.fallback_mood_level = fallbackMoodLevel;
  }
  if (Number.isInteger(moodLevel) && moodLevel >= 1 && moodLevel <= 5) {
    body.mood_level = moodLevel;
  }
  if (source) {
    body.source = source;
  }
  return api(`/api/entries/${encodeURIComponent(entryId)}/mood`, {
    method: 'POST',
    body,
    signal,
  });
}
