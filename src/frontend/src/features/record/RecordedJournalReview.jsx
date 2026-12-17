import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import AccountMenu from '../../components/layout/AccountMenu.jsx';
import JournalEditor from '../journal/JournalEditor.jsx';
import { useJournalEditor } from '../journal/useJournalEditor.js';
import AudioPlayback from './AudioPlayback.jsx';
import { journalReturn, resolveJournalOrigin } from '../journal/journalNavigation.js';

export default function RecordedJournalReview({ model, userId, draftId, recovered, onReset, openSidebar, sidebarOpen }) {
  const location = useLocation();
  const back = resolveJournalOrigin(location.state?.journalOrigin, userId)
    ? journalReturn(location.state, userId) : { to: '/', state: null, label: 'Back to Today' };
  const page = useRef(null);
  const [keepError, setKeepError] = useState('');
  const workspace = useJournalEditor({ userId, draftId, persistEmpty: !recovered, autoReview: true, initialValue: { content: recovered ? '' : model.reviewText },
    additionalWork: Boolean(model.capture.blob), onSaved: () => model.flow.reset(), onDiscard: onReset,
    canSave: () => !['connecting', 'recording', 'finalizing', 'proofreading', 'transcribing'].includes(model.flow.getSnapshot().phase),
    leaveMessage: model.capture.blob
      ? 'Leave this recording? Your journal draft stays in this tab for your account, but the audio will be lost. If device recovery is unavailable, copy your writing first.' : undefined,
    discardMessage: 'Discard this recording and journal draft? Your audio and writing will be removed from this tab.',
  });
  const { draft, save, change, discard, replaceContent, message } = workspace;
  const busy = save.status === 'saving' || save.status === 'preparing', uncertain = save.status === 'uncertain';
  const transcribing = model.phase === 'transcribing';
  useLayoutEffect(() => {
    model.flow.claimReview();
    window.scrollTo(0, 0);
    page.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }, [model.flow]);
  function keepAndReset() {
    if (save.locked.current || uncertain) return;
    if (!draft.persist()) { setKeepError('Could not keep the device draft. Copy your writing before starting another recording.'); return; }
    if (model.capture.blob && !window.confirm('Keep your journal text and start another recording? This audio will be lost.')) return;
    onReset();
  }
  return <main ref={page} className="aj-page journal-editor-page record-review-page" data-record-phase={model.phase} data-save-state={save.status}>
    <div className="aj-inner">
      <div className="record-review-header">
        <button className="aj-btn aj-btn-quiet record-sidebar-toggle" type="button" aria-label="Open sidebar"
          onClick={openSidebar} disabled={!openSidebar} aria-expanded={sidebarOpen} aria-controls="app-navigation-drawer">☰</button>
        <AccountMenu />
      </div>
      <Link className="aj-back" to={back.to} state={back.state}>← {back.label}</Link>
      <header className="aj-title"><h1>Review your journal</h1></header>
      <section className="record-review-tools" aria-label="Recording review tools">
        {!recovered && <p className="journal-editor-note">Recorded duration {String(Math.floor(model.elapsedSeconds / 60)).padStart(2, '0')}:{String(model.elapsedSeconds % 60).padStart(2, '0')}</p>}
        {recovered && <p className="journal-editor-note" role="status">{draft.recovery === 'restored'
          ? 'Recovered journal text. The original audio and transcript comparisons were kept only in memory and are no longer available.'
          : 'This recording draft could not be recovered. The original audio and transcript comparisons are no longer available.'}</p>}
        {model.capture.url && <AudioPlayback key={model.capture.url} url={model.capture.url} />}
        {model.error && <p className="aj-error" role="alert">{model.error}</p>}
        {model.warning && <p role="status">{model.warning}</p>}
        {!recovered && <details className="record-original">
          <summary>{model.proposedDraft ? 'Compare with original transcript' : 'Original confirmed transcript'}</summary>
          <p>{model.originalTranscript || 'No speech was confirmed. Listen to your audio and write your journal manually.'}</p>
          {model.incomplete && <p>The original transcription was incomplete. Review confirmed and unconfirmed words against your audio before saving.</p>}
          {model.unconfirmedText && <p>Unconfirmed last phrase: {model.unconfirmedText}</p>}
          <button className="aj-btn aj-btn-outline" type="button" disabled={busy || uncertain || transcribing || !model.originalTranscript}
            onClick={() => replaceContent(model.originalTranscript)}>Replace draft with original transcript</button>
        </details>}
        {transcribing && <><p role="status">Uploading and transcribing… up to 100 seconds. Your edits are kept.</p>
          <button className="aj-btn aj-btn-outline" type="button" onClick={model.flow.cancelUpload}>Cancel transcription</button></>}
        {model.canUpload && <div className="record-upload-actions"><p>New request · uses your transcription allowance.</p>
          <button className="aj-btn aj-btn-outline" type="button" disabled={busy || uncertain} onClick={() => {
            if (!save.locked.current && !uncertain) model.flow.transcribe();
          }}>
            {['failed', 'cancelled'].includes(model.uploadStatus) ? 'Retry transcription' : 'Transcribe recorded audio'}</button></div>}
        {model.uploadTranscript != null && <details className="record-original" open>
          <summary>Transcript from uploaded recording</summary><p>{model.uploadTranscript}</p>
          <button className="aj-btn aj-btn-outline" type="button" disabled={busy || uncertain || transcribing} onClick={() => {
            if (replaceContent(model.uploadTranscript)) model.flow.acceptUploadTranscript();
          }}>Replace draft with uploaded transcript</button>
        </details>}
        <button className="aj-btn aj-btn-quiet" type="button" disabled={busy || uncertain} onClick={keepAndReset}>Keep draft and record another</button>
        {keepError && <p className="aj-error" role="alert">{keepError}</p>}
      </section>
      <JournalEditor value={draft.draft} onChange={change} onSubmit={save.submit} onDiscard={discard}
        automaticTitle={!save.reviewed} automaticCategory={!save.reviewed} progressMessage={save.progressMessage}
        reviewReady={save.reviewed} reviewNotice={save.reviewNotice} submitLabel={save.reviewed ? 'Save journal' : 'Review journal'}
        status={save.status === 'idle' && draft.hasWork ? 'dirty' : save.status} errors={save.errors} message={message}
        storageStatus={draft.storageStatus} recovery={draft.recovery} onAcknowledgeUncertain={save.acknowledgeUncertain}
        saveDisabled={transcribing} discardLabel={recovered ? 'Discard draft' : 'Discard recording and draft'} />
    </div>
  </main>;
}
