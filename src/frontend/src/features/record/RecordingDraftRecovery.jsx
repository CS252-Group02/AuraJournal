import { useState } from 'react';
import JournalLink from '../journal/JournalLink.jsx';
import { readRecordingDrafts } from './recordingDrafts.js';

export default function RecordingDraftRecovery({ userId }) {
  const [recovery] = useState(() => readRecordingDrafts(userId));
  if (!recovery.drafts.length && !recovery.unavailable) return null;
  return <section className="record-draft-recovery" aria-labelledby="record-recovery-heading">
    <h2 id="record-recovery-heading">Unfinished recording journals</h2>
    {recovery.unavailable && <p role="status">Device draft recovery is unavailable. Copy your writing before leaving.</p>}
    <ul>{recovery.drafts.map((draft, index) => <li key={draft.draftId}>
      <JournalLink className="record-action" to={`/record?draft=${encodeURIComponent(draft.draftId)}`}>
        Resume draft {index + 1} · {draft.unavailable ? 'stored draft unavailable' : draft.journalDate || 'date not set'}
      </JournalLink>
    </li>)}</ul>
    {recovery.drafts.length > 0 && <p>Text only. Audio is no longer available after leaving the recording.</p>}
  </section>;
}
