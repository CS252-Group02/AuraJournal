import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeAuthChanges } from '../../lib/api.js';
import { readJournal } from './journalServices.js';

export function useJournalEntry(id) {
  const [state, setState] = useState({ id, entry: null, status: id ? 'loading' : 'idle', error: '' });
  const sequence = useRef(0), controller = useRef(null);
  const replace = useCallback(entry => {
    ++sequence.current; controller.current?.abort();
    setState({ id, entry, status: entry ? 'ready' : 'missing', error: '' });
  }, [id]);
  const reload = useCallback(async () => {
    const token = ++sequence.current; controller.current?.abort();
    if (!id) { setState({ id, entry: null, status: 'idle', error: '' }); return; }
    const pending = new AbortController(); controller.current = pending;
    setState(old => ({ ...old, id, status: 'loading', error: '' }));
    try {
      const entry = await readJournal(id, { signal: pending.signal });
      if (token === sequence.current) setState({ id, entry, status: 'ready', error: '' });
    } catch (error) {
      if (token !== sequence.current || pending.signal.aborted) return;
      setState(old => ({ id, entry: [404, 422].includes(error.status) ? null : old.id === id ? old.entry : null,
        status: [404, 422].includes(error.status) ? 'missing' : 'error', error: error.message }));
    }
  }, [id]);
  useEffect(() => {
    reload();
    const unsubscribe = subscribeAuthChanges(() => { ++sequence.current; controller.current?.abort(); setState({ id, entry: null, status: 'loading', error: '' }); });
    const focus = () => { if (document.visibilityState === 'visible') reload(); };
    window.addEventListener('focus', focus);
    return () => { ++sequence.current; controller.current?.abort(); unsubscribe(); window.removeEventListener('focus', focus); };
  }, [reload, id]);
  return { ...state, entry: state.id === id ? state.entry : null, status: state.id === id ? state.status : 'loading', reload, replace };
}
