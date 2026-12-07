import { validJournalDate } from './journalValidation.js';
import { toDateKey } from '../../lib/localDate.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatEntryDate(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  let day;
  if (days === 0) day = 'Today';
  else if (days === 1) day = 'Yesterday';
  else if (date.getFullYear() === now.getFullYear()) {
    day = date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  } else {
    day = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return `${day} · ${time}`;
}

// A journal date is a calendar label, independent of the timestamp's timezone.
export function journalDateKey(entry) {
  if (entry?.journal_date) return validJournalDate(entry.journal_date) ? entry.journal_date : '';
  const date = new Date(entry?.created_at);
  return Number.isNaN(date.getTime()) ? '' : toDateKey(date);
}

export function journalDateLabel(entry, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  const key = journalDateKey(entry);
  if (!key) return 'Date unavailable';
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(0);
  date.setFullYear(year, month - 1, day); date.setHours(12, 0, 0, 0);
  return date.toLocaleDateString(undefined, options);
}

export function entryTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unavailable' : date.toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function groupJournalMonths(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = journalDateKey(entry).slice(0, 7) || 'unavailable';
    if (!groups.has(key)) groups.set(key, { key, label: journalDateLabel(entry, { month: 'long', year: 'numeric' }), entries: [] });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()];
}
