import JournalLink from './JournalLink.jsx';
import { validJournalDate } from './journalValidation.js';
import { parseDateKey } from '../../lib/localDate.js';

function Draft({ draft }) {
  return <li className="home-draft">
    <div>
      <p>{draft.kind === 'writing' ? 'Written journal' : 'Recorded journal text'}
        {validJournalDate(draft.journalDate) && <span> · {parseDateKey(draft.journalDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>}</p>
      <p className="home-draft-meta">Last edited <time dateTime={new Date(draft.updatedAt).toISOString()}>
        {new Date(draft.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
      </time></p>
      {draft.attempt === 'uncertain' && <p className="home-draft-meta">The save may have completed. Check Journal before saving again.</p>}
    </div>
    <JournalLink className="home-resume-link" to={draft.to}
      aria-label={`${draft.attempt === 'uncertain' ? 'Review save status for' : 'Resume'} ${draft.kind === 'writing' ? 'written journal' : 'recorded journal text'}`}>
      {draft.attempt === 'uncertain' ? 'Review save status' : 'Resume'} <span aria-hidden="true">→</span>
    </JournalLink>
  </li>;
}

export default function ResumeJournalDrafts({ drafts }) {
  if (!drafts.length) return null;
  return <section className="home-drafts" aria-labelledby="home-drafts-heading">
    <h2 id="home-drafts-heading">Continue your journal</h2>
    <ul><Draft draft={drafts[0]} /></ul>
    {drafts.length > 1 && <details>
      <summary>Show {drafts.length - 1} more unfinished {drafts.length === 2 ? 'journal' : 'journals'}</summary>
      <ul>{drafts.slice(1).map(draft => <Draft key={draft.draftId} draft={draft} />)}</ul>
    </details>}
    {drafts.some(draft => draft.kind === 'recording') && <p className="home-draft-note">Recording drafts keep journal text only. Audio is no longer available.</p>}
  </section>;
}
