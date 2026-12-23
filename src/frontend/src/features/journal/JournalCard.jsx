import { categoryLabel } from './journalValidation.js';
import JournalLink from './JournalLink.jsx';
import { JournalPhotoThumbnail } from './JournalPhotos.jsx';
import { journalPresentation } from './entryText.js';
import { journalDateKey, journalDateLabel } from './formatEntryDate.js';

export default function JournalCard({ entry, previewText, dateLabel, dateTime = journalDateKey(entry), artwork = null }) {
  const presentation = journalPresentation(entry);
  const preview = previewText ?? presentation.preview;
  return (
    <JournalLink to={`/journal/${entry.id}`} className="journal-card bk-prev">
      <div className="journal-card-art">{entry.photos?.[0]
        ? <JournalPhotoThumbnail entryId={entry.id} photo={entry.photos[0]} fallback={artwork} /> : artwork}</div>
      <div className="journal-card-body">
        <span className="bk-tm"><time dateTime={dateTime}>{dateLabel ?? journalDateLabel(entry, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</time>
          {entry.category && <span className="journal-card-category"> · {categoryLabel(entry.category)}</span>}</span>
        <h3>{presentation.title}</h3>
        <p>{preview}</p>
        <div className="journal-card-meta bk-tm">
          <span>{presentation.minutes} min read</span>
          {presentation.hasReflection && <span className="aj-ai-badge">✦ AI reflection</span>}
        </div>
      </div>
    </JournalLink>
  );
}
