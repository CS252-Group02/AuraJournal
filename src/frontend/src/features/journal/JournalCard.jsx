import { categoryLabel } from './journalValidation.js';
import JournalLink from './JournalLink.jsx';

import { journalPresentation, entryTone } from './entryText.js';
import { journalDateKey, journalDateLabel } from './formatEntryDate.js';

export default function JournalCard({ entry, previewText, dateLabel, dateTime = journalDateKey(entry), artwork = null }) {
  const presentation = journalPresentation(entry);
  const preview = previewText ?? presentation.preview;
  return (
    <JournalLink to={`/journal/${entry.id}`} className={`journal-card tone-${entryTone(entry.id)}`}>
      <div className="journal-card-top">
        <h3>{presentation.title}</h3>
      </div>
      <div className="journal-card-body">
        <time className="aj-kicker" dateTime={dateTime}>{dateLabel ?? journalDateLabel(entry)}</time>
        {entry.category && <span className="journal-card-category">{categoryLabel(entry.category)}</span>}
        {artwork}
        {(preview || artwork) && <p>{preview}</p>}
        <div className="journal-card-meta">
          <span>{presentation.minutes} min read</span>
          {presentation.hasReflection && <span className="aj-ai-badge">✦ AI reflection</span>}
        </div>
      </div>
    </JournalLink>
  );
}
