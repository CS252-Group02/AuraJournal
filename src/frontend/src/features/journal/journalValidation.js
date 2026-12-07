import { toDateKey } from '../../lib/localDate.js';

export const MAX_JOURNAL_LENGTH = 5000;
// EntryCreate/EntryUpdate forbid extra fields. Do not enable metadata until the
// server publishes persisted fields, limits and an agreed category vocabulary.
export const journalLength = content => [...content].length;

export function createJournalDraft(initial = {}) {
  return {
    title: typeof initial.title === 'string' ? initial.title : '',
    category: typeof initial.category === 'string' ? initial.category : '',
    content: typeof initial.content === 'string' ? initial.content : '',
    journal_date: typeof initial.journal_date === 'string' ? initial.journal_date : toDateKey(new Date()),
  };
}

export function validJournalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 &&
    day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function hasJournalText(draft) {
  return Boolean(draft.content || draft.title || draft.category);
}

export function validateJournalDraft(draft) {
  const errors = {};
  if (!draft.content.trim()) errors.content = 'Write something before saving your journal.';
  else if (journalLength(draft.content) > MAX_JOURNAL_LENGTH) errors.content = 'Keep your journal within 5,000 characters. Your writing has not been shortened.';
  if (!validJournalDate(draft.journal_date)) errors.journal_date = 'Choose a valid journal date.';
  if (draft.title || draft.category) errors.metadata = 'This server cannot save title or category yet. Your metadata is kept in this draft; saving is paused to avoid losing it.';
  return errors;
}

export function journalPayload(draft) {
  const errors = validateJournalDraft(draft);
  if (Object.keys(errors).length) throw Object.assign(new Error('Review your journal before saving.'), { validation: errors });
  return { content: draft.content, journal_date: draft.journal_date };
}

export function journalSnapshot(entry) {
  if (!entry || !['id', 'content', 'journal_date', 'created_at', 'updated_at'].every(key => typeof entry[key] === 'string')) return undefined;
  return Object.fromEntries(['id', 'content', 'journal_date', 'created_at', 'updated_at'].map(key => [key, entry[key]]));
}
export function hasJournalChanges(draft, base) {
  return !base || draft.content.trim() !== base.content || draft.journal_date !== base.journal_date || Boolean(draft.title || draft.category);
}
