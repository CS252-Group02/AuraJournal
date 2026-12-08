import { toDateKey } from '../../lib/localDate.js';

export const MAX_JOURNAL_LENGTH = 5000;
export const MAX_TITLE_LENGTH = 100;
export const JOURNAL_CATEGORIES = Object.freeze({
  personal: 'Personal', study: 'Study', work: 'Work', habits: 'Habits', other: 'Other',
});
export const journalLength = content => [...content].length;

export function categoryLabel(category) {
  return Object.hasOwn(JOURNAL_CATEGORIES, category) ? JOURNAL_CATEGORIES[category] : 'Uncategorized';
}

const normalizedTitle = title => title.replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, '');

export function journalFields(draft) {
  return { content: draft.content.trim(), journal_date: draft.journal_date,
    title: normalizedTitle(draft.title) || null, category: draft.category || null };
}

export function matchesJournalFields(entry, fields) {
  return entry.content === fields.content && entry.journal_date === fields.journal_date &&
    (entry.title ?? null) === (fields.title ?? null) && (entry.category ?? null) === (fields.category ?? null);
}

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
  const title = normalizedTitle(draft.title);
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(title)) errors.title = 'Use a single line for the title.';
  else if (journalLength(title) > MAX_TITLE_LENGTH) errors.title = 'Keep your title within 100 characters.';
  if (draft.category && !Object.hasOwn(JOURNAL_CATEGORIES, draft.category)) errors.category = 'Choose a category from the list.';
  return errors;
}

export function journalPayload(draft) {
  const errors = validateJournalDraft(draft);
  if (Object.keys(errors).length) throw Object.assign(new Error('Review your journal before saving.'), { validation: errors });
  return { ...journalFields(draft), content: draft.content };
}

export function journalSnapshot(entry) {
  if (!entry || !['id', 'content', 'journal_date', 'created_at', 'updated_at'].every(key => typeof entry[key] === 'string')) return undefined;
  const { id, content, journal_date, created_at, updated_at, title = null, category = null } = entry;
  return { id, content, journal_date, created_at, updated_at, title, category };
}
export function hasJournalChanges(draft, base) {
  return !base || !matchesJournalFields(base, journalFields(draft));
}
