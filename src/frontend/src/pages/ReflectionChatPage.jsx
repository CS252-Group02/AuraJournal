import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../components/layout/PageHeader.jsx';
import { StatePanel } from '../components/ui/StatePanel.jsx';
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
  const { chatId } = useParams(), navigate = useNavigate(), location = useLocation();
  const [locale, setLocale] = useState(() => navigator.language?.startsWith('vi') ? 'vi' : 'en');
  const [workspace] = useState(() => createChatWorkspace());
  const state = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const drawer = useRef(null), historyButton = useRef(null), deleteDialog = useRef(null), menuButton = useRef(null), menu = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { workspace.list(); return () => workspace.cancelAll(); }, [workspace]);
  useEffect(() => subscribeAuthChanges(() => workspace.clear()), [workspace]);
  useEffect(() => {
    workspace.open(chatId); drawer.current?.close(); deleteDialog.current?.close(); setMenuOpen(false);
    const draft = location.state?.draft;
    if (chatId && typeof draft === 'string' && draft) {
      workspace.setDraft(draft);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [workspace, chatId]);
  useEffect(() => {
    if (!menuOpen) return;
    function outside(event) { if (!menu.current?.contains(event.target)) setMenuOpen(false); }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menuOpen]);
  async function newChat() { const id = await workspace.create(); if (id) navigate(`/reflection-chat/${id}`); }
  async function deleteChat() {
    if (await workspace.remove()) { deleteDialog.current?.close(); navigate('/reflection-chat'); }
  }
  function closeDelete() { deleteDialog.current?.close(); menuButton.current?.focus(); }
  function openDelete() { setMenuOpen(false); deleteDialog.current?.showModal(); }
  function closeMenu() { setMenuOpen(false); menuButton.current?.focus(); }
  function closeHistory() { drawer.current?.close(); historyButton.current?.focus(); }
  const history = <>
    <h2 className="aj-kicker">Saved chats</h2>
    {state.listStatus === 'loading' && <p role="status">Loading chats…</p>}
    {state.listError && <div role="alert"><p>{state.listError}</p><button onClick={() => workspace.list()}>Retry history</button></div>}
    <ul className="chat-history-list">{state.chats.map(chat => <li key={chat.id}>
      <Link to={`/reflection-chat/${chat.id}`} aria-current={chat.id === chatId ? 'page' : undefined}>{chat.title}</Link>
    </li>)}</ul>
    {state.cursor && <button type="button" onClick={() => workspace.list(true)} disabled={state.listStatus === 'loading'}>Load more chats</button>}
  </>;
  if (state.listStatus === 'disabled') return <main className="aj-page chat-page">
    <PageHeader />
    <header className="chat-header"><h1>Reflection Chat</h1></header>
    <StatePanel title="Reflection Chat is turned off" action={<Link className="aj-btn aj-btn-outline" to="/reflection">Open weekly recap</Link>}>
      It isn’t available on this server right now. Your journals and weekly recap still work.
    </StatePanel>
  </main>;
  return <main className="aj-page chat-page">
    <PageHeader />
    <header className="chat-header"><h1>Reflection Chat</h1>
      <div className="chat-header-actions">
        <button ref={historyButton} type="button" className="aj-btn aj-btn-quiet chat-history-toggle" onClick={() => drawer.current?.showModal()}>Saved chats</button>
        <button type="button" className="aj-btn chat-new" onClick={newChat} disabled={state.creating}>
          {state.creating ? 'Creating…' : <><span aria-hidden="true">+</span> New journal chat</>}
        </button>
      </div>
    </header>
    <div className="chat-workspace">
      <aside className="chat-history" aria-label="Saved conversations">{history}</aside>
      <dialog ref={drawer} className="chat-history-dialog" aria-label="Saved conversations" onCancel={event => { event.preventDefault(); closeHistory(); }}>
        <button type="button" className="aj-btn aj-btn-quiet chat-history-close" onClick={closeHistory}>Close history</button>{history}
      </dialog>
      <section className="chat-conversation" aria-label="Reflection conversation" aria-busy={state.status === 'loading'}>
        {!chatId && <div className="chat-empty" aria-hidden="true">✦</div>}
        {state.status === 'loading' && <p role="status">Loading conversation…</p>}
        {state.error && <div role="alert"><p>{state.error}</p><button onClick={() => workspace.refresh()}>Reload conversation</button> <Link to="/reflection-chat">Back to chats</Link></div>}
        {state.chatId === chatId && state.detail && <><div className="chat-conversation-header"><h2>{state.detail.chat.title}</h2>
          <div className="chat-more" ref={menu} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) { event.preventDefault(); closeMenu(); } }}>
            <button ref={menuButton} type="button" className="aj-btn aj-btn-quiet chat-more-toggle" aria-label="Chat options"
              aria-haspopup="true" aria-expanded={menuOpen} aria-controls="chat-more-menu" onClick={() => setMenuOpen(open => !open)}>
              <span aria-hidden="true">⋯</span></button>
            {menuOpen && <div id="chat-more-menu" className="chat-more-menu">
              <button type="button" className="chat-more-delete" onClick={openDelete}>Delete chat</button>
            </div>}
          </div></div>
          {!state.detail.chat.use_journals && <section className="chat-journal-access" aria-label="Journal access">
            <p>{journalNotice}</p>
            <button type="button" className="aj-btn" disabled={state.accessPending || state.refreshing || state.deleting || state.needsRefresh}
              onClick={workspace.confirmJournalAccess}>{state.accessPending ? 'Confirming…' : 'Continue with journals'}</button>
          </section>}
          <ChatMessages key={chatId} state={state} onOlder={() => workspace.older()} renderSources={turn => <ChatSources sources={turn.sources} />} renderSupport={turn => turn.support_kind && <SupportOptions key={`${turn.turn_id}:${locale}`} kind={turn.support_kind} locale={locale} />} />
          {state.detail.chat.use_journals && <>
            <ChatComposer state={state} locale={locale} onLocale={setLocale} onDraft={workspace.setDraft} onSend={workspace.send} />
            <p className="chat-journal-note">{journalNotice}</p>
          </>}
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
