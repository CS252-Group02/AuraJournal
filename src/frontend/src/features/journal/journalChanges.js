// Invalidation only: never retain private journal data in an application cache.
const listeners = new Set();
export function journalChanged() { listeners.forEach(listener => listener()); }
export function subscribeJournalChanges(listener) { listeners.add(listener); return () => listeners.delete(listener); }
