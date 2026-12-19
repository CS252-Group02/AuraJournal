import { useCallback, useEffect, useRef, useState } from 'react';
import { api, subscribeAuthChanges } from '../../lib/api.js';
import { subscribeJournalChanges } from './journalChanges.js';

export function useJournalEntries(path = '/api/entries') {
  const [state, setState] = useState({ path, entries: [], status: path ? 'loading' : 'idle', error: '' });
  const request = useRef(0), controller = useRef(null);
  const load = useCallback(async () => {
    const token = ++request.current;
    controller.current?.abort();
    if (!path) { setState({ path, entries: [], status: 'idle', error: '' }); return; }
    const pending = new AbortController(); controller.current = pending;
    setState(old => ({ ...old, path, entries: old.path === path ? old.entries : [], status: 'loading', error: '' }));
    try {
      const entries = await api(path, { signal: pending.signal, cache: 'no-store' });
      if (!Array.isArray(entries)) throw new Error('Could not read the journal list. Try again.');
      if (token === request.current) setState({ path, entries, status: 'ready', error: '' });
    } catch (failure) {
      if (token === request.current && !pending.signal.aborted) setState(old => ({ ...old, path, status: 'error', error: failure.message }));
    }
  }, [path]);
  useEffect(() => {
    load();
    const unsubscribe = subscribeJournalChanges(load);
    const auth = subscribeAuthChanges(() => {
      ++request.current; controller.current?.abort();
      setState({ path, entries: [], status: path ? 'loading' : 'idle', error: '' });
    });
    const focus = () => { if (document.visibilityState === 'visible') load(); };
    window.addEventListener('focus', focus);
    return () => { ++request.current; controller.current?.abort(); unsubscribe(); auth(); window.removeEventListener('focus', focus); };
  }, [load, path]);
  const setEntries = useCallback(update => setState(old => ({ ...old, entries: typeof update === 'function' ? update(old.entries) : update })), []);
  return { ...state, entries: path && state.path === path ? state.entries : [],
    status: !path ? 'idle' : state.path === path ? state.status : 'loading', setEntries, reload: load };
}
