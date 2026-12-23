import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Spread from '../components/layout/Spread.jsx';
import NavigationIcon from '../components/layout/NavigationIcon.jsx';
import { weekSearch } from '../components/layout/navigation.js';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import { useAuth } from '../auth/Auth.jsx';
import { subscribeAuthChanges } from '../lib/api.js';
import ChatSources from '../features/reflection-chat/ChatSources.jsx';
import SupportOptions from '../features/reflection-chat/SupportOptions.jsx';
import ChatMessages from '../features/reflection-chat/ChatMessages.jsx';
import ChatComposer from '../features/reflection-chat/ChatComposer.jsx';
import { createChatWorkspace } from '../features/reflection-chat/chatWorkspace.js';
import { useLumiSignal } from '../components/lumi/lumiContext.js';

const journalNotice = 'Use your saved journals for this conversation.';
const starters = [
  'What did I write about last week?',
  'Find a journal entry I can revisit.',
];

export default function ReflectionChatPage() {
  useLumiSignal({ isReflecting: true });
  const { user } = useAuth();
  return <ChatWorkspace key={user.id} />;
}

function ChatWorkspace() {
  const { chatId } = useParams(), navigate = useNavigate(), location = useLocation();
  const week = weekSearch(location.search);
  const weeklyPage = '/reflection' + week;
  const chatPath = id => (id ? `/reflection-chat/${id}` : '/reflection-chat') + week;
  const [locale, setLocale] = useState(() => navigator.language?.startsWith('vi') ? 'vi' : 'en');
  const [workspace] = useState(() => createChatWorkspace());
  const state = useSyncExternalStore(workspace.subscribe, workspace.getSnapshot);
  const drawer = useRef(null), historyButton = useRef(null), deleteDialog = useRef(null), menuButton = useRef(null), menu = useRef(null);
  const page = useRef(null), input = useRef(null), focusDraft = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { workspace.list(); return () => workspace.cancelAll(); }, [workspace]);
  useEffect(() => subscribeAuthChanges(() => workspace.clear()), [workspace]);
  useEffect(() => {
    const viewport = window.visualViewport, element = page.current;
    if (!viewport || !element) return;
    function fitViewport() {
      if (viewport.scale === 1) element.style.setProperty('--chat-viewport', `${viewport.height}px`);
      else element.style.removeProperty('--chat-viewport');
    }
    fitViewport();
    viewport.addEventListener('resize', fitViewport);
    return () => viewport.removeEventListener('resize', fitViewport);
  }, []);
  useEffect(() => {
    workspace.open(chatId); drawer.current?.close(); deleteDialog.current?.close(); setMenuOpen(false);
    const draft = location.state?.draft;
    if (chatId && typeof draft === 'string' && draft) {
      workspace.setDraft(draft);
      navigate(location.pathname + week, { replace: true, state: null });
    }
  }, [workspace, chatId]);
  useEffect(() => {
    if (focusDraft.current && !chatId && state.chatId === null && input.current) {
      focusDraft.current = false;
      input.current.focus({ preventScroll: true });
    }
  }, [chatId, state.chatId]);
  useEffect(() => {
    if (!menuOpen) return;
    function outside(event) { if (!menu.current?.contains(event.target)) setMenuOpen(false); }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [menuOpen]);
  function newChat() {
    drawer.current?.close();
    if (!chatId) {
      input.current?.focus({ preventScroll: true });
      return;
    }
    focusDraft.current = true;
    navigate(chatPath());
  }
  function send(replyLocale) {
    if (chatId) workspace.send(replyLocale);
    else workspace.start(replyLocale, id => navigate(chatPath(id), { replace: true }));
  }
  async function deleteChat() {
    if (await workspace.remove()) { deleteDialog.current?.close(); navigate(chatPath()); }
  }
  function closeDelete() { deleteDialog.current?.close(); menuButton.current?.focus(); }
  function openDelete() { setMenuOpen(false); deleteDialog.current?.showModal(); }
  function closeMenu() { setMenuOpen(false); menuButton.current?.focus(); }
  function closeHistory() { drawer.current?.close(); historyButton.current?.focus(); }
  const detail = state.chatId === chatId ? state.detail : null;
  const start = !chatId && state.chatId === null;
  const canCompose = start || detail?.chat.use_journals;
  const newChatButton = <button type="button" className="aj-btn aj-btn-outline chat-new" onClick={newChat}>
    <NavigationIcon name="new" /> New chat
  </button>;
  const history = <>
    <h2>Saved chats</h2>
    {state.listStatus === 'loading' && <p role="status">Loading chats…</p>}
    {state.listError && <div role="alert"><p>{state.listError}</p><button className="aj-btn aj-btn-quiet" onClick={() => workspace.list()}>Retry history</button></div>}
    {state.listStatus === 'ready' && state.chats.length === 0 && <p>No saved chats yet.</p>}
    <ul className="chat-history-list">{state.chats.map(chat => <li key={chat.id}>
      <Link to={chatPath(chat.id)} onClick={() => drawer.current?.close()} aria-current={chat.id === chatId ? 'page' : undefined}><NavigationIcon name="chat" /><span>{chat.title}</span></Link>
    </li>)}</ul>
    {state.cursor && <button className="aj-btn aj-btn-quiet" type="button" onClick={() => workspace.list(true)} disabled={state.listStatus === 'loading'}>Load more chats</button>}
  </>;
  if (state.listStatus === 'disabled') return <Spread className="chat-page chat-page-disabled" leftRun={['Reflection Chat']} rightRun={['Turned off']}
    left={<h1 className="bk-h">Reflection Chat</h1>}
    right={<StatePanel title="Reflection Chat is turned off" action={<Link className="aj-btn aj-btn-outline" to={weeklyPage}>Open Weekly Reflection</Link>}>
      It isn’t available on this server right now. Your journals and weekly recap still work.
    </StatePanel>} />;
  return <main ref={page} className="spread-host chat-page">
    <Spread as="div" className="chat-workspace" leftRun={['Reflection Chat', 'Saved chats']} rightRun={[detail ? 'Keep talking' : 'New conversation']}
      left={<>
        <Link className="aj-back" to={weeklyPage}>← Back to Weekly Reflection</Link>
        <header className="chat-header"><h1 className="bk-h">Reflection Chat</h1>
          <div className="chat-header-actions">
            <button ref={historyButton} type="button" className="aj-btn aj-btn-quiet chat-history-toggle" aria-haspopup="dialog" aria-controls="chat-history-dialog" onClick={() => drawer.current?.showModal()}>Saved chats</button>
          </div>
        </header>
        <aside className="chat-history" aria-label="Saved conversations">{newChatButton}{history}</aside>
        <dialog ref={drawer} id="chat-history-dialog" className="chat-history-dialog" aria-label="Saved conversations" onCancel={event => { event.preventDefault(); closeHistory(); }}>
          <button type="button" className="aj-btn aj-btn-quiet chat-history-close" onClick={closeHistory}>Close history</button>{newChatButton}{history}
        </dialog>
      </>}
      right={<section className="bk-fill chat-conversation" aria-label="Reflection conversation" aria-busy={state.status === 'loading'}>
        {detail && <div className="chat-conversation-header"><h2 className="bk-h">{detail.chat.title}</h2>
          <div className="chat-more" ref={menu} onKeyDown={event => { if (event.key === 'Escape' && menuOpen) { event.preventDefault(); closeMenu(); } }}>
            <button ref={menuButton} type="button" className="aj-btn aj-btn-quiet chat-more-toggle" aria-label="Chat options"
              aria-haspopup="true" aria-expanded={menuOpen} aria-controls="chat-more-menu" onClick={() => setMenuOpen(open => !open)}>
              <span aria-hidden="true">⋯</span></button>
            {menuOpen && <div id="chat-more-menu" className="chat-more-menu">
              <button type="button" className="chat-more-delete" onClick={openDelete}>Delete chat</button>
            </div>}
          </div></div>}
        {chatId && !detail && state.status !== 'error' && <p className="chat-status" role="status">Loading conversation…</p>}
        {chatId && !canCompose && state.error && <div className="chat-status" role="alert"><p>{state.error}</p><button className="aj-btn aj-btn-outline" disabled={state.refreshing} onClick={() => workspace.refresh()}>Reload conversation</button> <Link to={chatPath()}>Back to chats</Link></div>}
        {detail && !detail.chat.use_journals && <section className="chat-journal-access" aria-label="Journal access">
            <p>{journalNotice}</p>
            <button type="button" className="aj-btn" disabled={state.accessPending || state.refreshing || state.deleting || state.needsRefresh}
              onClick={workspace.confirmJournalAccess}>{state.accessPending ? 'Confirming…' : 'Continue with journals'}</button>
        </section>}
        {detail && <ChatMessages key={chatId} state={state} onOlder={workspace.older} renderSources={turn => <ChatSources sources={turn.sources} />} renderSupport={turn => turn.support_kind && <SupportOptions key={`${turn.turn_id}:${locale}`} kind={turn.support_kind} locale={locale} />} />}
        {start && <div className="chat-empty"><div className="chat-welcome">
          <span className="chat-avatar"><NavigationIcon name="reflection" /></span>
          <h2 className="bk-h">What would you like to revisit?</h2>
          <div className="chat-starters">{starters.map(prompt => <button key={prompt} type="button" className="chat-starter" disabled={state.creating}
            onClick={() => { workspace.setDraft(prompt); input.current?.focus({ preventScroll: true }); }}>{prompt}</button>)}</div>
        </div></div>}
        {canCompose && <div className="chat-footer">
          <ChatComposer state={state} locale={locale} onLocale={setLocale} onDraft={workspace.setDraft} onSend={send} onReload={workspace.refresh} inputRef={input} />
          <p className="chat-journal-note" id="chat-journal-note"><Link to="/privacy">Privacy</Link></p>
        </div>}
      </section>} />
    <dialog ref={deleteDialog} className="aj-dialog" aria-labelledby="chat-delete-title" aria-describedby="chat-delete-description"
      onCancel={event => { event.preventDefault(); if (!state.deleting) closeDelete(); }}>
      <h2 id="chat-delete-title">Delete this conversation?</h2>
      <p id="chat-delete-description">This permanently deletes the conversation and its messages. This cannot be undone.</p>
      {state.deleteError && <p role="alert">{state.deleteError}</p>}
      <div className="aj-dialog-actions"><button className="aj-btn aj-btn-quiet" autoFocus disabled={state.deleting} onClick={closeDelete}>Cancel</button>
      <button className="aj-btn aj-btn-danger-solid" disabled={state.deleting} onClick={deleteChat}>{state.deleting ? 'Deleting…' : 'Delete conversation'}</button></div>
    </dialog>
  </main>;
}
