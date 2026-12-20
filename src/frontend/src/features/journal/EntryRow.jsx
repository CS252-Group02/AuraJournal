import JournalLink from './JournalLink.jsx';
import JournalCardArtwork from './JournalCardArtwork.jsx';
import { categoryLabel } from './journalValidation.js';
import { journalPresentation } from './entryText.js';
import { journalDateKey, journalDateLabel } from './formatEntryDate.js';

const CATEGORY_TONES = { personal: 'sage', study: 'butter', work: 'sky', habits: 'lavender', other: 'rose' };

export function categoryTone(category) {
  return CATEGORY_TONES[category] || 'none';
}

export function entryTime(entry) {
  const value = new Date(entry?.created_at);
  return Number.isNaN(value.getTime()) ? '' : value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export default function EntryRow({ entry, when = 'date', current = false, className = '' }) {
  const view = journalPresentation(entry);
  const stamp = when === 'time' ? entryTime(entry) : journalDateLabel(entry, { weekday: 'short', day: 'numeric', month: 'short' });
  return <JournalLink to={`/journal/${entry.id}`} className={`bk-row${current ? ' is-current' : ''} ${className}`.trim()}
    aria-current={current ? 'page' : undefined}>
    <div className="bk-thumb"><JournalCardArtwork key={`${entry.id}:${entry.updated_at}`} entryId={entry.id} /></div>
    <div>
      <span className="bk-tm"><time dateTime={journalDateKey(entry)}>{stamp}</time>{entry.category && <> · {categoryLabel(entry.category)}</>}</span>
      <b>{view.title}</b>
    </div>
    <span className={`bk-dot tone-${categoryTone(entry.category)}`} aria-hidden="true" />
  </JournalLink>;
}
