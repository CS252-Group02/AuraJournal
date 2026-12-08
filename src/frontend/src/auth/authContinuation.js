import { internalDestination, locationDestination } from '../lib/internalDestination.js';
import { CONTEXT_LIFETIME, resolveJournalOrigin } from '../features/journal/journalNavigation.js';

const KEY = 'aurajournal:auth-continuation';
const ACCOUNT = 'aurajournal:navigation-account';

// Tab-local metadata only. Recovery text remains in the existing account-scoped
// draft store. Storage failures simply use Today after signing in.
export function createAuthContinuationStore({ storage = () => globalThis.sessionStorage, now = Date.now } = {}) {
  let cleared = false;
  function read(key) { try { return JSON.parse(storage().getItem(key)); } catch { return null; } }
  function write(key, value) { try { storage().setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
  function remove(key) { try { storage().removeItem(key); } catch { /* Optional continuity. */ } }
  return {
    rememberAccount(userId) { write(ACCOUNT, userId); },
    capture(location, userId = read(ACCOUNT)) {
      const to = locationDestination(location);
      if (!to) return;
      if (write(KEY, { to, userId, at: now(), journalOrigin: resolveJournalOrigin(location.state?.journalOrigin, userId, now()) })) cleared = false;
    },
    take(userId) {
      const saved = read(KEY); remove(KEY);
      if (cleared || !saved || !Number.isFinite(saved.at) || saved.at > now() || now() - saved.at >= CONTEXT_LIFETIME ||
          (saved.userId && saved.userId !== userId)) return { to: '/', state: null };
      const to = internalDestination(saved.to);
      const origin = resolveJournalOrigin(saved.journalOrigin, userId, now());
      return { to: to || '/', state: origin ? { journalOrigin: origin } : null };
    },
    clear() { cleared = true; remove(KEY); remove(ACCOUNT); },
  };
}
