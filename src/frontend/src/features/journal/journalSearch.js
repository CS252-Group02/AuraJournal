import { JOURNAL_CATEGORIES, journalLength, validJournalDate } from './journalValidation.js';

export function readSearchParams(params) {
  return { q: (params.get('q') || '').trim(), start: params.get('start') || '', end: params.get('end') || '',
    category: params.get('category') || '', sort: params.get('sort') === 'oldest' ? 'oldest' : 'newest' };
}
export function hasServerFilters({ q, start, end, sort, category }) { return Boolean(q || start || end || category || sort === 'oldest'); }
export function invalidRange({ start, end }) { return Boolean(start && end && start > end); }
export function journalSearchError(search) {
  if (search.category && search.category !== 'uncategorized' && !Object.hasOwn(JOURNAL_CATEGORIES, search.category)) return 'Choose a supported journal category.';
  if ((search.start && !validJournalDate(search.start)) || (search.end && !validJournalDate(search.end))) return 'Use valid journal dates in YYYY-MM-DD form.';
  if (invalidRange(search)) return 'The “from” date must be on or before the “to” date.';
  if (journalLength(search.q) > 5000 || search.q.includes('\0')) return 'Search must contain at most 5,000 characters and no null characters.';
  return '';
}
export function entrySearchPath(search) {
  if (journalSearchError(search)) return null;
  const query = new URLSearchParams();
  if (search.q) query.set('q', search.q);
  if (search.start) query.set('start', search.start);
  if (search.end) query.set('end', search.end);
  if (search.category) query.set('category', search.category);
  // Unfiltered GET defaults to created_at. History always requests journal-date ordering.
  query.set('sort', search.sort);
  return `/api/entries?${query}`;
}
