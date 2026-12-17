import { useEffect, useState } from 'react';
import { api, subscribeAuthChanges } from '../../lib/api.js';
import { subscribeJournalChanges } from './journalChanges.js';
import { JOURNAL_CATEGORIES } from './journalValidation.js';
import { entrySearchPath } from './journalSearch.js';

export function useJournalCategoryCounts(search) {
  const query = entrySearchPath({ ...search, category: '' })?.split('?')[1];
  const path = query ? `/api/entries/category-counts?${query.replace(/&?sort=(newest|oldest)/, '')}` : null;
  const [state, setState] = useState(null);
  useEffect(() => {
    let active = true, controller;
    async function load() {
      controller?.abort();
      const pending = new AbortController(); controller = pending;
      setState(null);
      if (!path || !active) return;
      try {
        const counts = await api(path, { signal: pending.signal, cache: 'no-store' });
        if (active && !pending.signal.aborted && counts && [...Object.keys(JOURNAL_CATEGORIES), 'uncategorized'].every(key => Number.isInteger(counts[key]) && counts[key] >= 0)) {
          setState({ path, counts });
        }
      } catch { /* Counts are supplementary; never replace collection errors. */ }
    }
    load();
    const unsubscribe = subscribeJournalChanges(load);
    const auth = subscribeAuthChanges(() => { active = false; controller?.abort(); setState(null); });
    window.addEventListener('focus', load);
    return () => { active = false; controller?.abort(); unsubscribe(); auth(); window.removeEventListener('focus', load); };
  }, [path]);
  return state?.path === path ? state.counts : null;
}
