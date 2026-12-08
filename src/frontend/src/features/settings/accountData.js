import { JOURNAL_DRAFT_PREFIX } from '../journal/journalDraftStorage.js';
import { clearLastOpened } from '../journal/recentlyOpened.js';
import { parseDateKey } from '../../lib/localDate.js';

export const DELETE_WORD = 'DELETE';
export const ACCOUNT_DELETED_KEY = 'aurajournal:account-deleted';

function dayLabel(key) {
  const date = parseDateKey(key);
  return date ? date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : key;
}

export function exportMarkdown(journals, exportedOn) {
  const lines = ['# My AuraJournal', '', `Exported ${dayLabel(exportedOn)} · ${journals.length} ${journals.length === 1 ? 'journal' : 'journals'}`];
  for (const journal of journals) {
    lines.push('', '---', '', `## ${dayLabel(journal.journal_date)}`, '');
    if (journal.title) lines.push(`**${journal.title}**`, '');
    lines.push(String(journal.content ?? '').trim());
  }
  return `${lines.join('\n')}\n`;
}

export function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function forgetAccountOnDevice(userId, session = globalThis.sessionStorage) {
  clearLastOpened(userId);
  try {
    const prefix = `${JOURNAL_DRAFT_PREFIX}${encodeURIComponent(userId)}:`;
    const keys = Array.from({ length: session.length }, (_, index) => session.key(index));
    for (const key of keys) if (key?.startsWith(prefix)) session.removeItem(key);
    session.setItem(ACCOUNT_DELETED_KEY, '1');
  } catch {}
}

export function takeAccountDeletedNotice(session = globalThis.sessionStorage) {
  try {
    if (!session.getItem(ACCOUNT_DELETED_KEY)) return false;
    session.removeItem(ACCOUNT_DELETED_KEY);
    return true;
  } catch { return false; }
}
