import { Link } from 'react-router-dom';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createChatWorkspace } from './chatWorkspace.js';
import { chatApi } from './chatApi.js';
import { subscribeAuthChanges } from '../../lib/api.js';
import ChatMessages from './ChatMessages.jsx';
import ChatComposer from './ChatComposer.jsx';
import ChatSources from './ChatSources.jsx';
import SupportOptions from './SupportOptions.jsx';

export default function ContextDiscussion({ context, label, question = '', onBack }) {
  const [workspace] = useState(() => createChatWorkspace());
  const state = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
  const [locale, setLocale] = useState(() => navigator.language?.startsWith('vi') ? 'vi' : 'en');
  const input = useRef(null);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    chatApi.scoped(context, controller.signal).then(async chat => {
      if (!active) return;
      await workspace.open(chat.id);
      if (active && question && !workspace.getSnapshot().draft) workspace.setDraft(question);
    }).catch(e => { if (active) setError(e.message); });
    const unsubscribe = subscribeAuthChanges(() => { active = false; controller.abort(); workspace.clear(); });
    return () => { active = false; controller.abort(); unsubscribe(); workspace.cancelAll(); };
  }, [context, workspace, attempt]);
  return <section className="context-discussion" aria-label={label}>
    <div className="entry-actions"><button type="button" className="aj-btn aj-btn-quiet" onClick={onBack}>Back</button><span>{label}</span></div>
    {error && <p role="alert">{error} <button type="button" onClick={() => {setError('');setAttempt(n => n+1);}}>Retry</button></p>}
    {!state.detail && !error && state.status !== 'error' && <p role="status">Loading conversation...</p>}
    {!state.detail && state.status === 'error' && <p role="alert">{state.error} <button onClick={() => workspace.refresh()}>Retry</button></p>}
    {state.detail && <>
      <ChatMessages state={state} onOlder={workspace.older} renderSources={turn => <ChatSources sources={turn.sources} />}
        renderSupport={turn => turn.support_kind && <SupportOptions kind={turn.support_kind} locale={locale} />} />
      {!state.detail.chat.use_journals ? <button type="button" onClick={workspace.confirmJournalAccess}>Continue with journals</button> :
        <ChatComposer state={state} locale={locale} onLocale={setLocale} onDraft={workspace.setDraft}
          onSend={workspace.send} onReload={workspace.refresh} inputRef={input} />}
      <p id="chat-journal-note" className="bk-meta-s"><Link to="/privacy">Privacy</Link></p>
    </>}
  </section>;
}
