import { chatApi } from './chatApi.js';
import { readLocalDay } from '../../lib/useLocalDay.js';

export function mergeBy(items, added, key) {
  return [...new Map([...items, ...added].map(item => [item[key], item])).values()];
}

// Own request lifetimes separately from React rendering. Tokens also guard
// transports that complete after abort (including the server finishing a turn).
export function createChatWorkspace(api = chatApi) {
  let state = { chats: [], cursor: null, listStatus: 'idle', listError: '', chatId: null,
    detail: null, status: 'idle', error: '', draft: '', sending: false, retry: null, retryAt: 0, needsRefresh: false };
  const listeners = new Set(), jobs = new Map(), drafts = new Map();
  function update(patch) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); }
  function cancel(slot) { jobs.get(slot)?.abort(); jobs.delete(slot); }
  function job(slot) {
    cancel(slot);
    const controller = new AbortController(); jobs.set(slot, controller);
    return { signal: controller.signal, current: () => jobs.get(slot) === controller && !controller.signal.aborted };
  }
  function cancelAll() { [...jobs.keys()].forEach(cancel); }
  async function list(more = false) {
    const task = job('list');
    update({ listStatus: 'loading', listError: '' });
    try {
      const data = await api.list(more ? state.cursor : null, task.signal);
      if (task.current()) {
        const summary = data.chats.find(chat => chat.id === state.chatId);
        update({ chats: more ? mergeBy(state.chats, data.chats, 'id') : data.chats,
          cursor: data.next_cursor, listStatus: 'ready',
          ...(summary && state.detail ? { detail: { ...state.detail, chat: { ...state.detail.chat, title: summary.title } } } : {}) });
      }
    } catch (error) { if (task.current()) update(error.status === 404 ? { listStatus: 'disabled', listError: '' } : { listStatus: 'error', listError: error.message }); }
  }
  async function open(id) {
    // The first send has already initialized this conversation from POST.
    if (id && id === state.chatId && state.detail) return;
    drafts.set(state.chatId, { draft: state.draft, retry: state.retry || state.pending, retryAt: state.retryAt });
    cancel('detail'); cancel('turn'); cancel('older'); cancel('create'); cancel('delete'); cancel('access');
    update({ chatId: id || null, detail: null, status: id ? 'loading' : 'idle', error: '',
      draft: drafts.get(id || null)?.draft || '', retry: drafts.get(id)?.retry || null, retryAt: drafts.get(id)?.retryAt || 0,
      sending: false, pending: null, refreshing: false, loadingOlder: false, creating: false, deleting: false, deleteError: '', accessPending: false, needsRefresh: false });
    if (!id) return;
    const task = job('detail');
    try {
      const data = await api.read(id, null, task.signal);
      if (task.current()) {
        const saved = state.retry && data.turns.some(turn => turn.turn_id === state.retry.turn_id);
        update({ detail: data, status: 'ready', ...(saved ? { draft: '', retry: null } : {}) });
        if (saved) drafts.delete(id);
      }
    } catch (error) { if (task.current()) update({ status: 'error', error: error.message }); }
  }
  // Browsing a week must not create a conversation or acknowledge access.
  async function loadScoped(context) {
    const task = job('scope');
    update({ status: 'loading', error: '' });
    try {
      const chat = await api.findScoped(context, task.signal);
      if (!task.current()) return;
      if (chat) await open(chat.id);
      else update({ status: 'ready' });
    } catch (error) {
      if (task.current()) update(error.status === 404
        ? { listStatus: 'disabled' } : { status: 'error', error: error.message });
    }
  }
  async function start(locale, onCreated, context) {
    const message = state.draft.trim();
    if (state.chatId || state.creating || state.listStatus === 'disabled' || !message || state.draft.length > 2000) return;
    const task = job('create'); update({ creating: true, error: '' });
    let chat, existing;
    try {
      chat = context ? await api.scoped(context, task.signal) : await api.create(task.signal);
      // A different tab may have started this week's thread since our lookup.
      if (context && chat.revision && task.current()) existing = await api.read(chat.id, null, task.signal);
    } catch (error) {
      if (task.current()) update(error.status === 404 ? { creating: false, listStatus: 'disabled' } : { creating: false, error: error.message });
      return;
    }
    if (!task.current()) return;
    drafts.delete(null);
    update({ chatId: chat.id, detail: existing ?? { chat, turns: [], next_before_revision: null },
      status: 'ready', creating: false, chats: [chat, ...state.chats.filter(item => item.id !== chat.id)] });
    if (state.listStatus === 'loading') list();
    onCreated?.(chat.id);
    if (task.current()) await send(locale);
  }
  async function older() {
    if (!state.detail?.next_before_revision || state.loadingOlder) return;
    const task = job('older'); update({ loadingOlder: true, error: '' });
    try {
      const data = await api.read(state.chatId, state.detail.next_before_revision, task.signal);
      if (task.current()) update({ detail: { ...state.detail,
        turns: mergeBy(data.turns, state.detail.turns, 'turn_id'), next_before_revision: data.next_before_revision }, loadingOlder: false });
    } catch (error) { if (task.current()) update({ loadingOlder: false, error: error.message }); }
  }
  async function refresh() {
    if (!state.chatId) return;
    const task = job('detail');
    update({ refreshing: true, error: '' });
    try {
      const data = await api.read(state.chatId, null, task.signal);
      if (!task.current()) return;
      const saved = state.retry && data.turns.some(turn => turn.turn_id === state.retry.turn_id);
      update({ detail: data, status: 'ready', refreshing: false, needsRefresh: false,
        ...(saved ? { draft: '', retry: null, error: '' } : {}) });
      if (saved) drafts.delete(state.chatId);
    } catch (error) { if (task.current()) update({ refreshing: false, needsRefresh: true, error: error.message }); }
  }
  async function send(locale) {
    const message = state.draft.trim();
    if (state.deleting || state.sending || state.needsRefresh || state.refreshing || state.accessPending || state.retryAt > Date.now() || !state.detail?.chat.use_journals || !message || message.length > 2000) return;
    const id = state.chatId;
    const payload = state.retry?.message === message && state.retry.locale === locale
      ? { ...state.retry, expected_revision: state.detail.chat.revision }
      : { turn_id: crypto.randomUUID(), expected_revision: state.detail.chat.revision, message, locale,
          timezone: readLocalDay().timezone };
    // History reads can finish independently of a failed turn. A successful
    // turn refreshes the list below and supersedes any older read through job().
    const task = job('turn'); update({ sending: true, pending: payload, retry: payload, error: '' });
    try {
      const turn = await api.send(id, payload, task.signal);
      if (!task.current()) return;
      drafts.delete(id);
      update({ detail: { ...state.detail, chat: { ...state.detail.chat, revision: turn.revision },
        turns: mergeBy(state.detail.turns, [turn], 'turn_id') }, draft: '', sending: false, pending: null, retry: null });
      list();
    } catch (error) {
      if (!task.current()) return;
      const message = error.status === 502 && error.code === 'reflection_review_rejected'
        ? 'Couldn’t prepare a reply for this message. Try rephrasing it.' : error.message;
      update({ sending: false, pending: null, error: message,
        retryAt: error.status === 429 ? Date.now() + (error.retryAfter ?? 30) * 1000 : 0 });
      if (error.status === 409) {
        update({ needsRefresh: true });
        await refresh();
        if (task.current() && state.retry && !state.needsRefresh) update({ error: 'The conversation changed. Review the latest messages, then send again.' });
      }
    }
  }
  async function confirmJournalAccess() {
    if (!state.detail || state.detail.chat.use_journals || state.accessPending || state.refreshing || state.deleting || state.needsRefresh) return;
    const id = state.chatId, task = job('access');
    cancel('turn'); cancel('detail'); cancel('older');
    update({ accessPending: true, sending: false, pending: null, loadingOlder: false, error: '' });
    try {
      const chat = await api.access(id, { use_journals: true,
        expected_journal_access_version: state.detail.chat.journal_access_version }, task.signal);
      if (!task.current()) return;
      update({ detail: { ...state.detail, chat } });
      await refresh();
      if (task.current()) update({ accessPending: false });
    } catch (error) {
      if (!task.current()) return;
      // A lost PATCH response may still have changed consent on the server.
      // Reload instead of assuming the old control value is authoritative.
      update({ needsRefresh: true });
      await refresh();
      if (task.current()) update({ accessPending: false,
        error: state.needsRefresh ? state.error : error.status === 409
          ? 'Journal access changed in another tab. Review this conversation before continuing.'
          : 'Could not confirm journal access. The conversation has been reloaded.' });
    }
  }
  async function remove() {
    if (!state.chatId || state.deleting) return false;
    const id = state.chatId, task = job('delete');
    cancel('access');
    cancel('turn'); cancel('detail'); cancel('older');
    update({ deleting: true, deleteError: '', sending: false, pending: null, accessPending: false, refreshing: false });
    try {
      await api.remove(id, task.signal);
      if (!task.current()) return false;
      cancel('list'); drafts.delete(id);
      update({ deleting: false, chats: state.chats.filter(chat => chat.id !== id), detail: null, draft: '', retry: null });
      return true;
    } catch (error) {
      if (task.current()) update({ deleting: false, deleteError: error.message, error: 'Deletion could not be confirmed. Reload the conversation before continuing.', needsRefresh: true });
      return false;
    }
  }
  return { subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); }, getSnapshot: () => state,
    list, open, loadScoped, start, older, send, refresh, remove, confirmJournalAccess, cancelAll,
    setDraft: draft => update({ draft, retry: draft.trim() === state.retry?.message ? state.retry : null }),
    clear() { cancelAll(); drafts.clear(); update({ chats: [], detail: null, draft: '', chatId: null, sending: false, pending: null, retry: null, retryAt: 0, creating: false, loadingOlder: false, refreshing: false, accessPending: false, needsRefresh: false, error: '' }); },
  };
}
