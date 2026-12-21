import JournalLink from './JournalLink.jsx';
import NavigationIcon from '../../components/layout/NavigationIcon.jsx';
import { validJournalDate } from './journalValidation.js';
import { parseDateKey } from '../../lib/localDate.js';

function Draft({ draft }) {
  const kind = draft.kind === 'writing' ? 'Written journal' : 'Recorded journal text';
  const date = validJournalDate(draft.journalDate) ? parseDateKey(draft.journalDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const edited = new Date(draft.updatedAt);
  return <li className="home-draft">
    <JournalLink className="bk-choice home-resume-link" to={draft.to}
      aria-label={`${draft.attempt === 'uncertain' ? 'Review save status for' : 'Resume'} ${draft.kind === 'writing' ? 'written journal' : 'recorded journal text'}`}>
      <span className="bk-ci" aria-hidden="true"><NavigationIcon name={draft.kind === 'writing' ? 'history' : 'microphone'} /></span>
      <span>
        <b>{draft.attempt === 'uncertain' ? 'Review save status' : 'Continue unfinished journal'}</b>
        <p>{kind}{date && ` · ${date}`} · last edited <time dateTime={edited.toISOString()}>
          {edited.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time></p>
        {draft.attempt === 'uncertain' && <p className="home-draft-meta">The save may have completed. Check History before saving again.</p>}
      </span>
      <span className="bk-go" aria-hidden="true">→</span>
    </JournalLink>
  </li>;
}

export default function ResumeJournalDrafts({ drafts }) {
  if (!drafts.length) return null;
  return <section className="home-drafts" aria-labelledby="home-drafts-heading">
    <h3 id="home-drafts-heading" className="visually-hidden">Continue your journal</h3>
    <ul className="bk-rows"><Draft draft={drafts[0]} /></ul>
    {drafts.length > 1 && <details>
      <summary>Show {drafts.length - 1} more unfinished {drafts.length === 2 ? 'journal' : 'journals'}</summary>
      <ul className="bk-rows">{drafts.slice(1).map(draft => <Draft key={draft.draftId} draft={draft} />)}</ul>
    </details>}
    {drafts.some(draft => draft.kind === 'recording') && <p className="home-draft-note bk-fine">Audio is no longer available.</p>}
  </section>;
}
