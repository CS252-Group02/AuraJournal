import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../components/layout/PageHeader.jsx';
import { useAuth } from '../auth/Auth.jsx';
import { subscribeAuthChanges } from '../lib/api.js';
import ChatSources from '../features/reflection-chat/ChatSources.jsx';
import SupportOptions from '../features/reflection-chat/SupportOptions.jsx';
import ChatMessages from '../features/reflection-chat/ChatMessages.jsx';
import ChatComposer from '../features/reflection-chat/ChatComposer.jsx';
import { createChatWorkspace } from '../features/reflection-chat/chatWorkspace.js';

const journalNotice = 'AuraJournal sends selected excerpts from your saved journals to Groq to answer your questions.';

export default function ReflectionChatPage() {
  const { user } = useAuth();
  return <ChatWorkspace key={user.id} />;
}

function ChatWorkspace() {
  const { chatId } = useParams(), navigate = useNavigate();
  const [locale, setLocale] = useState(() => navigator.language?.startsWith('vi') ? 'vi' : 'en');
  const [workspace] = useState(() => createChatWorkspace());
  const state = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const drawer = useRef(null), historyButton = useRef(null), deleteDialog = useRef(null), deleteButton = useRef(null);
  useEffect(() => { workspace.list(); return () => workspace.cancelAll(); }, [workspace]);
  useEffect(() => subscribeAuthChanges(() => workspace.clear()), [workspace]);
  useEffect(() => { workspace.open(chatId); drawer.current?.close(); deleteDialog.current?.close(); }, [workspace, chatId]);
  async function newChat() { const id = await workspace.create(); if (id) navigate(`/reflection-chat/${id}`); }
  async function deleteChat() {
    if (await workspace.remove()) { deleteDialog.current?.close(); navigate('/reflection-chat'); }
  }
  function closeDelete() { deleteDialog.current?.close(); deleteButton.current?.focus(); }
  function closeHistory() { drawer.current?.close(); historyButton.current?.focus(); }
  const history = <>
    <h2>Saved chats</h2>
    <p>{journalNotice}</p>
    <button type="button" className="aj-btn" onClick={newChat} disabled={state.creating}>{state.creating ? 'Creating…' : 'New journal chat'}</button>
    {state.listStatus === 'loading' && <p role="status">Loading chats…</p>}
    {state.listError && <div role="alert"><p>{state.listError}</p><button onClick={() => workspace.list()}>Retry history</button></div>}
    {state.listStatus === 'ready' && !state.chats.length && <p>Your saved conversations will appear here.</p>}
    <ul className="chat-history-list">{state.chats.map(chat => <li key={chat.id}>
      <Link to={`/reflection-chat/${chat.id}`} aria-current={chat.id === chatId ? 'page' : undefined}>{chat.title}</Link>
    </li>)}</ul>
    {state.cursor && <button type="button" onClick={() => workspace.list(true)} disabled={state.listStatus === 'loading'}>Load more chats</button>}
  </>;
  return <main className="aj-page chat-page">
    <PageHeader />
    <header className="chat-header"><div><p className="aj-kicker">A space to think</p><h1>Reflection Chat</h1></div>
      <button ref={historyButton} type="button" className="aj-btn chat-history-toggle" onClick={() => drawer.current?.showModal()}>Saved chats</button>
    </header>
    <div className="chat-workspace">
      <aside className="chat-history" aria-label="Saved conversations">{history}</aside>
      <dialog ref={drawer} className="chat-history-dialog" aria-label="Saved conversations" onCancel={event => { event.preventDefault(); closeHistory(); }}>
        <button type="button" className="aj-btn" onClick={closeHistory}>Close history</button>{history}
      </dialog>
      <section className="chat-conversation" aria-label="Reflection conversation" aria-busy={state.status === 'loading'}>
        {!chatId && <div className="chat-empty"><h2>What would you like to look up?</h2><p>{journalNotice}</p><button className="aj-btn" onClick={newChat} disabled={state.creating}>Start a journal chat</button></div>}
        {state.status === 'loading' && <p role="status">Loading conversation…</p>}
        {state.error && <div role="alert"><p>{state.error}</p><button onClick={() => workspace.refresh()}>Reload conversation</button> <Link to="/reflection-chat">Back to chats</Link></div>}
        {state.chatId === chatId && state.detail && <><div className="chat-conversation-header"><h2>{state.detail.chat.title}</h2>
          <button ref={deleteButton} className="aj-btn aj-btn-danger" onClick={() => deleteDialog.current?.showModal()}>Delete chat</button></div>
          <section className="chat-journal-access" aria-label="Journal access">
            <p>{journalNotice}</p>
            {!state.detail.chat.use_journals && <button type="button" className="aj-btn" disabled={state.accessPending || state.refreshing || state.deleting || state.needsRefresh}
              onClick={workspace.confirmJournalAccess}>{state.accessPending ? 'Confirming…' : 'Continue with journals'}</button>}
          </section>
          <ChatMessages key={chatId} state={state} onOlder={() => workspace.older()} renderSources={turn => <ChatSources sources={turn.sources} />} renderSupport={turn => turn.support_kind && <SupportOptions key={`${turn.turn_id}:${locale}`} kind={turn.support_kind} locale={locale} />} />
          {state.detail.chat.use_journals && <ChatComposer state={state} locale={locale} onLocale={setLocale} onDraft={workspace.setDraft} onSend={workspace.send} />}
        </>}
      </section>
      <dialog ref={deleteDialog} className="aj-dialog" aria-labelledby="chat-delete-title" aria-describedby="chat-delete-description"
        onCancel={event => { event.preventDefault(); if (!state.deleting) closeDelete(); }}>
        <h2 id="chat-delete-title">Delete this conversation?</h2>
        <p id="chat-delete-description">This permanently deletes the conversation and its messages. This cannot be undone.</p>
        {state.deleteError && <p role="alert">{state.deleteError}</p>}
        <div className="entry-actions"><button className="aj-btn aj-btn-quiet" autoFocus disabled={state.deleting} onClick={closeDelete}>Cancel</button>
        <button className="aj-btn aj-btn-danger-solid" disabled={state.deleting} onClick={deleteChat}>{state.deleting ? 'Deleting…' : 'Delete conversation'}</button></div>
      </dialog>
    </div>
  </main>;
}
