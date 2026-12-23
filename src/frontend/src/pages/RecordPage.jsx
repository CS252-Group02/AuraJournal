import RecordButton from '../features/record/RecordButton.jsx';
import TranscriptView from '../features/record/TranscriptView.jsx';
import { useRecordFlow } from '../features/record/useRecordFlow.js';
import { useLayoutEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import Spread from '../components/layout/Spread.jsx';
import JournalMethodSwitch from '../features/journal/JournalMethodSwitch.jsx';
import { runDate } from '../features/journal/runDate.js';
import { journalReturn, resolveJournalOrigin } from '../features/journal/journalNavigation.js';
import { useJournalNavigationGuard } from '../features/journal/useJournalNavigationGuard.js';
import { useAuth } from '../auth/Auth.jsx';
import RecordedJournalReview from '../features/record/RecordedJournalReview.jsx';
import RecordingDraftRecovery from '../features/record/RecordingDraftRecovery.jsx';
import { isRecordingDraftId, recordingDraftId } from '../features/record/recordingDrafts.js';
import { useLumiSignal } from '../components/lumi/lumiContext.js';

function RecordContent({ userId, services }) {
  const model = useRecordFlow(services);
  useLumiSignal({ isRecording: ['connecting', 'recording', 'finalizing'].includes(model.phase) });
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
    recovered={recovered} onReset={resetReview} />;
  const live = model.phase === 'recording';
  const status = { ready: 'Press record and start talking', connecting: 'Connecting…', recording: 'Recording · transcript updates as you talk',
    finalizing: 'Finishing your recording…', transcribing: 'Transcribing your recording…', proofreading: 'Proofreading your words…', error: 'Recording stopped' }[model.phase] || '';
  return <Spread as="main" className="record-page" aria-label="Record journal" data-record-phase={model.phase}
    leftRun={['New page', runDate()]} rightRun={[live ? 'Live transcript' : 'Transcript']}
    left={<>
      <Link className="aj-back record-back" to={back.to} state={back.state}>← {back.label}</Link>
      <h1 className="visually-hidden">Record a journal</h1>
      <JournalMethodSwitch />
      <RecordButton model={model} onReset={reset} />
      {model.phase === 'ready' && <RecordingDraftRecovery userId={userId} />}
    </>}
    right={<div className="bk-fill record-sheet"><TranscriptView model={model} /></div>}
    rightFoot={<span className="bk-meta-s record-status">{status}</span>} />;
}

export default function RecordPage(props) {
  const { user } = useAuth();
  return <RecordContent key={user.id} userId={user.id} {...props} />;
}
