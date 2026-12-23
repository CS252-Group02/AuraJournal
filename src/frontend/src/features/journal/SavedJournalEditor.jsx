import { useEffect, useLayoutEffect, useRef } from 'react';
import JournalEditor from './JournalEditor.jsx';
import { useJournalEdit } from './useJournalEdit.js';
import { journalDateLabel } from './formatEntryDate.js';
import { categoryLabel } from './journalValidation.js';
import { useLumiSignal } from '../../components/lumi/lumiContext.js';
import { useMusic } from '../music/MusicContext.jsx';

export default function SavedJournalEditor(props) {
  useLumiSignal({ isWriting: true });
  const music = useMusic();
  const edit = useJournalEdit(props), area = useRef(null);
  const { draft, status, errors, message, dirty, conflict, unknown } = edit;
  const setTypingMood = music?.setTypingMood;
  const clearTypingMood = music?.clearTypingMood;
  useEffect(() => {
    if (!setTypingMood) return undefined;
    setTypingMood(draft.draft.content);
  }, [draft.draft.content, setTypingMood]);
  useEffect(() => () => {
    clearTypingMood?.();
  }, [clearTypingMood]);
  useLayoutEffect(() => { area.current?.querySelector('textarea')?.focus({ preventScroll: true }); }, []);
  const busy = status === 'saving' || status === 'checking';
  const conflictNotice = conflict && <aside className="journal-edit-conflict" role="alert">
      <p>The saved journal has changed since this draft began. Your edits have not been applied.</p>
      <details open><summary>Current saved version · {journalDateLabel(props.entry)}</summary>
        {props.entry.title && <p>{props.entry.title}</p>}
        <p>{categoryLabel(props.entry.category)}</p><p>{props.entry.content}</p>
      </details>
      <button className="aj-btn aj-btn-outline" type="button" disabled={busy} onClick={edit.keepAgainstLatest}>Keep my draft against this version</button>
    </aside>;
  return <div ref={area} className="spread-host entry-edit" role="region" aria-label="Edit saved journal">
    <JournalEditor aside={<>{props.aside}{conflictNotice}</>} leftRun={props.leftRun} rightRun={props.rightRun} value={draft.draft} onChange={edit.change} onSubmit={edit.save} onDiscard={edit.cancel}
      status={status} errors={errors} message={message} storageStatus={draft.storageStatus} recovery={draft.recovery}
      submitLabel="Save changes" discardLabel="Cancel" readOnly={unknown || busy}
      saveDisabled={!dirty || conflict || unknown || busy} showArtDisclosure={draft.draft.content.trim() !== draft.baseline?.content}
      uncertainFeedback={unknown ? <div className="journal-save-uncertain" role="alert">
        <p>The update result is unconfirmed. Your edit draft is kept. Check this journal’s saved version before trying another update.</p>
        <button className="aj-btn aj-btn-outline" type="button" disabled={busy} onClick={() => edit.reconcile()}>Check saved changes</button>
        <button className="aj-btn aj-btn-quiet" type="button" disabled={busy} onClick={() => edit.reconcile(true)}>Check and allow retry</button>
      </div> : null} />
  </div>;
}
