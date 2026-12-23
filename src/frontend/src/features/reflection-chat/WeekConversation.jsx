import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import NavigationIcon from '../../components/layout/NavigationIcon.jsx';
import { subscribeAuthChanges } from '../../lib/api.js';
import { createChatWorkspace } from './chatWorkspace.js';
import ChatComposer from './ChatComposer.jsx';
import ChatMessages from './ChatMessages.jsx';
import ChatSources from './ChatSources.jsx';
import SupportOptions from './SupportOptions.jsx';

export default function WeekConversation({ weekKey, label, questions, initialQuestion }) {
  const context = `week:${weekKey}`;
  const [workspace] = useState(() => createChatWorkspace());
  const state = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot, workspace.getSnapshot);
  const [locale, setLocale] = useState(() => globalThis.navigator?.language?.startsWith('vi') ? 'vi' : 'en');
  const input = useRef(null);
  const seeded = useRef(false);
  const [showQuestions, setShowQuestions] = useState(false);

  useEffect(() => {
    workspace.loadScoped(context);
    const unsubscribe = subscribeAuthChanges(workspace.clear);
    return () => { unsubscribe(); workspace.cancelAll(); };
  }, [context, workspace]);

  // Older links may select a question before the saved reflection has loaded.
  useEffect(() => {
    if (state.status !== 'ready' || !initialQuestion || seeded.current) return;
    seeded.current = true;
    if (!workspace.getSnapshot().draft) workspace.setDraft(initialQuestion);
  }, [initialQuestion, state.status, workspace]);

  function choosePrompt(text) {
    if (state.draft.trim()) return;
    seeded.current = true;
    setShowQuestions(false);
    workspace.setDraft(text);
    input.current?.focus({ preventScroll: true });
  }
  function send(language) {
    if (state.chatId) workspace.send(language);
    else workspace.start(language, undefined, context);
  }

  const busy = state.creating || state.sending;
  const draftPrompt = locale === 'vi'
    ? 'Những điều gì nổi bật trong nhật ký của tôi tuần này?'
    : 'What stood out in my journal entries this week?';
  const empty = !state.detail?.turns.length && !state.sending;
  const needsAccess = state.detail && !state.detail.chat.use_journals;
  return <section className="bk-fill chat-conversation week-conversation" aria-label={`Conversation for ${label}`}>
    <header className="reflection-navigation">
      <h2 className="bk-h">Conversation</h2>
      <Link to={`/reflection-chat?week=${weekKey}`} className="aj-btn aj-btn-quiet">
        <NavigationIcon name="chat" /> Saved chats
      </Link>
    </header>
    {state.listStatus === 'disabled' ? <p className="chat-status" role="status">Reflection Chat is turned off.</p>
      : state.status === 'error' ? <div className="chat-status" role="alert">
        <p>{state.error}</p>
        <button type="button" className="aj-btn aj-btn-outline" onClick={() => workspace.loadScoped(context)}>Retry</button>
      </div>
      : state.status !== 'ready' ? <p role="status">Loading conversation…</p>
      : <>
        {empty ? <div className="week-welcome">
          <span className="chat-avatar"><NavigationIcon name="reflection" /></span>
          <h3>Let’s talk about your week</h3>
          <p>{label}</p>
        </div> : <ChatMessages state={state} onOlder={workspace.older}
          renderSources={turn => <ChatSources sources={turn.sources} />}
          renderSupport={turn => turn.support_kind && <SupportOptions kind={turn.support_kind} locale={locale} />} />}
        {needsAccess ? <div className="chat-journal-access">
          <p>Allow this conversation to use journal entries from {label}.</p>
          {state.error && <p role="alert">{state.error}</p>}
          <button type="button" className="aj-btn" disabled={state.accessPending || state.refreshing}
            onClick={state.needsRefresh ? workspace.refresh : workspace.confirmJournalAccess}>
            {state.needsRefresh ? 'Reload conversation' : 'Continue with journals'}
          </button>
        </div> : <div className="chat-footer">
          <div className="week-prompts">
            <button className="aj-btn aj-btn-outline week-discuss" type="button" disabled={busy || !!state.draft.trim()}
              onClick={() => choosePrompt(draftPrompt)}><NavigationIcon name="reflection" /> Discuss week</button>
            {questions.length > 0 && <button type="button" className="aj-btn aj-btn-quiet" aria-expanded={showQuestions}
              disabled={busy || !!state.draft.trim()} onClick={() => setShowQuestions(!showQuestions)}>
              {showQuestions ? 'Hide prompts' : 'More prompts'}
            </button>}
          </div>
          {showQuestions && <div className="chat-starters">{questions.map((question, index) =>
            <button className="chat-starter" type="button" key={index} onClick={() => choosePrompt(question)}>{question}</button>)}</div>}
          <ChatComposer state={state} locale={locale} onLocale={setLocale} inputRef={input} onSend={send}
            onDraft={text => { seeded.current = true; setShowQuestions(false); workspace.setDraft(text); }}
            onReload={workspace.refresh} placeholder="Ask about this week">
            <span id="chat-journal-note">This week’s entries · <Link to="/privacy">Privacy</Link></span>
          </ChatComposer>
        </div>}
      </>}
  </section>;
}
