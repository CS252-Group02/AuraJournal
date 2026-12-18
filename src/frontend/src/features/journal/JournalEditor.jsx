import { Link } from 'react-router-dom';
import AutomaticArtDisclosure from '../pixelMemories/AutomaticArtDisclosure.jsx';
import { JOURNAL_CATEGORIES, journalLength, MAX_JOURNAL_LENGTH } from './journalValidation.js';

// Controlled presentation: recorded review and saved-entry editing can reuse the
// fields without inheriting creation, storage, navigation or API ownership.
export default function JournalEditor({ value, onChange, onSubmit, onDiscard, status = 'idle', errors = {},
  message = '', storageStatus = 'empty', recovery, onAcknowledgeUncertain, saveDisabled = false, discardLabel = 'Discard draft', submitLabel = 'Save journal', readOnly = false, uncertainFeedback, showArtDisclosure = true,
  automaticTitle = false, automaticCategory = false, progressMessage = 'Saving…', reviewReady = false, reviewNotice = '' }) {
  const busy = status === 'saving' || status === 'checking' || status === 'preparing';
  const count = journalLength(value.content);
  return <form className="journal-editor" onSubmit={onSubmit} noValidate aria-label="Journal editor" aria-busy={busy}>
    {reviewReady && !busy && !['uncertain', 'saved', 'session-expired'].includes(status) && <section className="journal-editor-review" aria-label="Journal review" role="status">
      <h2>Ready to review</h2>
      <p>Check your title and category. You can edit any field before saving.</p>
      {reviewNotice && <p>{reviewNotice}</p>}
    </section>}
    <div className="journal-editor-metadata">
      <div><label htmlFor="journal-title">Title</label>
        <input id="journal-title" value={value.title} readOnly={busy || readOnly}
          placeholder={automaticTitle ? 'Leave blank for an AI title' : undefined}
          onChange={event => onChange('title', event.target.value)}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={[automaticTitle && 'journal-title-hint', errors.title && 'journal-title-error'].filter(Boolean).join(' ') || undefined} />
        {automaticTitle && <p id="journal-title-hint" className="journal-editor-note">Preparing suggestions sends your text to Groq for a title if this is blank. You can edit it before saving. If unavailable, a date title is used.</p>}
        {errors.title && <p id="journal-title-error" className="aj-error" role="alert">{errors.title}</p>}</div>
      <div><label htmlFor="journal-category">Category</label>
        <select id="journal-category" value={value.category} disabled={busy || readOnly}
          onChange={event => onChange('category', event.target.value)}
          aria-invalid={Boolean(errors.category)}
          aria-describedby={[automaticCategory && 'journal-category-hint', errors.category && 'journal-category-error'].filter(Boolean).join(' ') || undefined}>
          <option value="">{automaticCategory ? 'Choose automatically' : 'Uncategorized'}</option>
          {Object.entries(JOURNAL_CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          {value.category && !Object.hasOwn(JOURNAL_CATEGORIES, value.category) &&
            <option value={value.category} disabled>Unavailable category</option>}
        </select>
        {automaticCategory && <p id="journal-category-hint" className="journal-editor-note">Preparing suggestions sends your text to Groq for a category if none is selected. You can change it before saving. If unavailable, it remains Uncategorized.</p>}
        {errors.category && <p id="journal-category-error" className="aj-error" role="alert">{errors.category}</p>}</div>
    </div>
    <div className="journal-editor-date"><label htmlFor="journal-date">Journal date</label>
      <input id="journal-date" type="date" value={value.journal_date} readOnly={busy || readOnly} required
        min="0001-01-01" max="9999-12-31" onChange={event => onChange('journal_date', event.target.value)}
        aria-invalid={Boolean(errors.journal_date)} aria-describedby={errors.journal_date ? 'journal-date-error' : undefined} />
      {errors.journal_date && <p id="journal-date-error" className="aj-error" role="alert">{errors.journal_date}</p>}</div>
    <label className="journal-editor-label" htmlFor="journal-content">What’s on your mind?</label>
    <textarea id="journal-content" value={value.content} onChange={event => onChange('content', event.target.value)}
      rows={14} readOnly={busy || readOnly} required placeholder="Start here…"
      aria-invalid={Boolean(errors.content) || count > MAX_JOURNAL_LENGTH}
      aria-describedby={`journal-content-count journal-draft-privacy${showArtDisclosure ? ' journal-art-disclosure' : ''}${errors.content ? ' journal-content-error' : ''}`} />
    {errors.content && <p id="journal-content-error" className="aj-error" role="alert">{errors.content}</p>}
    <div className="journal-editor-progress"><span id="journal-content-count" className={count > MAX_JOURNAL_LENGTH ? 'aj-error' : ''}>
      {count.toLocaleString()}/{MAX_JOURNAL_LENGTH.toLocaleString()}</span>
      <span role="status">{status === 'checking' ? 'Checking…' : busy ? progressMessage : status === 'saved' ? 'Saved' : storageStatus === 'unavailable' ? 'Device recovery unavailable' :
        storageStatus === 'stored' || storageStatus === 'restored' ? 'Draft kept in this tab' : 'New draft'}</span></div>
    <p id="journal-draft-privacy" className="journal-editor-note">Your draft stays in this tab on this device for up to 24 hours, even after you log out. Discard deletes it.</p>
    {recovery === 'restored' && <p className="journal-editor-note" role="status">Your unfinished journal was restored.</p>}
    {recovery === 'expired' && <p className="journal-editor-note" role="status">The previous device draft expired after 24 hours.</p>}
    {storageStatus === 'unavailable' && <p className="aj-error" role="alert">Browser storage is unavailable or the stored draft could not be read. Copy your writing before leaving; recovery cannot be guaranteed.</p>}
    {showArtDisclosure && <AutomaticArtDisclosure id="journal-art-disclosure" />}
    {uncertainFeedback || (status === 'uncertain' && <div className="journal-save-uncertain" role="alert">
      <p>The save result is unknown. This journal may already be saved. Your draft is still here.</p>
      <Link to="/history" target="_blank" rel="noopener noreferrer">Check Journal in a new tab ↗</Link>
      <button type="button" className="aj-btn aj-btn-outline" onClick={onAcknowledgeUncertain}>I checked Journal — allow another save</button>
    </div>)}
    {status === 'session-expired' && <p className="aj-error" role="alert">Your session expired. Sign in to the same account in this tab to recover your draft.</p>}
    {message && <p className="aj-error" role="alert">{message} Your draft is still here.</p>}
    <div className="journal-editor-actions">
      <button type="button" className="aj-btn aj-btn-quiet" onClick={onDiscard} disabled={busy}>{discardLabel}</button>
      <button type="submit" className="aj-btn" disabled={busy || saveDisabled || status === 'uncertain'}>{status === 'checking' ? 'Checking…' : busy ? progressMessage : submitLabel}</button>
    </div>
  </form>;
}
