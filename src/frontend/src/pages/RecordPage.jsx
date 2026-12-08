import RecordButton from '../features/record/RecordButton.jsx';
import RecordBackground from '../features/record/RecordBackground.jsx';
import TranscriptView from '../features/record/TranscriptView.jsx';
import { useRecordFlow } from '../features/record/useRecordFlow.js';
import { useLayoutEffect } from 'react';
import { Link, useLocation, useOutletContext, useSearchParams } from 'react-router-dom';
import AccountMenu from '../components/layout/AccountMenu.jsx';
import { journalReturn, resolveJournalOrigin } from '../features/journal/journalNavigation.js';
import { useJournalNavigationGuard } from '../features/journal/useJournalNavigationGuard.js';
import { useAuth } from '../auth/Auth.jsx';
import RecordedJournalReview from '../features/record/RecordedJournalReview.jsx';
import RecordingDraftRecovery from '../features/record/RecordingDraftRecovery.jsx';
import { isRecordingDraftId, recordingDraftId } from '../features/record/recordingDrafts.js';

function JournalMascot() {
  return (
    <aside className="record-mascot" aria-label="Your journal companion">
      <div className="record-mascot-art" aria-hidden="true">
        <div className="record-mascot-face">
          <span className="record-mascot-eyes" />
          <span className="record-mascot-blush" />
        </div>
      </div>
    </aside>
  );
}

function RecordContent({ userId, backgroundImage, backgroundStatus = 'ready', onOpenSidebar, services }) {
  const model = useRecordFlow(services);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const back = resolveJournalOrigin(location.state?.journalOrigin, userId)
    ? journalReturn(location.state, userId) : { to: '/', state: null, label: 'Back to Today' };
  const requestedDraft = params.get('draft');
  const recovered = !model.takeId && isRecordingDraftId(requestedDraft);
  const draftId = recovered ? requestedDraft : model.takeId ? recordingDraftId(model.takeId) : null;
  const reviewing = recovered || Boolean(model.draftClaimed || (model.phase === 'review' && !model.reviewPending));
  // Review text is recoverable; expose its existing identity for same-account
  // session recovery. Changing search must never remount the capture owner.
  useLayoutEffect(() => {
    if (reviewing && draftId && requestedDraft !== draftId) {
      const next = new URLSearchParams(params); next.set('draft', draftId);
      setParams(next, { replace: true, state: location.state });
    }
  }, [reviewing, draftId, requestedDraft]);
  const shell = useOutletContext();
  const openSidebar = onOpenSidebar || shell?.openSidebar;
  function confirmDiscard() {
    if (!model.hasUnsavedWork) return true;
    const message = model.phase === 'recording'
      ? 'Stop recording and discard this take and its transcript?'
      : model.phase === 'connecting' ? 'Cancel this recording request?'
        : 'Discard this take and unfinished transcript? Your audio and text will be lost.';
    return window.confirm(message);
  }
  useJournalNavigationGuard(confirmDiscard, model.hasUnsavedWork, { enabled: !reviewing });
  function reset() {
    if (!confirmDiscard()) return;
    model.flow.reset();
  }
  function resetReview() {
    model.flow.reset();
    setParams({}, { replace: true, state: location.state });
  }
  if (reviewing) return <RecordedJournalReview key={draftId} userId={userId} draftId={draftId} model={model}
    recovered={recovered} onReset={resetReview} openSidebar={openSidebar} sidebarOpen={shell?.sidebarOpen} />;
  return (
    <main className="record-page" aria-label="Record journal" data-record-phase={model.phase} data-has-record-image={Boolean(backgroundImage)}>
      <RecordBackground key={`${backgroundStatus}:${backgroundImage || ''}`} imageUrl={backgroundImage} status={backgroundStatus} />

      <header className="record-header">
        <button className="record-sidebar-toggle" type="button" aria-label="Open sidebar" disabled={!openSidebar} onClick={openSidebar}
          aria-expanded={shell?.sidebarOpen} aria-controls={shell ? 'app-navigation-drawer' : undefined}>
          <span aria-hidden="true">»</span>
        </button>
        <div className="record-brand">
          <h1>{'✦  AuraJournal'}</h1>
        </div>
        <AccountMenu />
      </header>

      <div className="record-content">
        <RecordButton model={model} onReset={reset} />
        <TranscriptView model={model} />
        {model.phase === 'ready' && <RecordingDraftRecovery userId={userId} />}
      </div>

      <JournalMascot />

      <Link className="record-back" to={back.to} state={back.state}>← {back.label}</Link>
    </main>
  );
}

export default function RecordPage(props) {
  const { user } = useAuth();
  return <RecordContent key={user.id} userId={user.id} {...props} />;
}
