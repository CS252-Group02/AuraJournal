import { api } from '../../lib/api.js';
import { DELETE_WORD } from './accountData.js';

export async function fetchExport(signal) {
  const journals = await api('/api/entries/export', { signal, cache: 'no-store' });
  if (!Array.isArray(journals)) throw new Error('Invalid journal export');
  return journals;
}

export function deleteAccount() {
  return api('/api/auth/me', { method: 'DELETE', body: { confirmation: DELETE_WORD } });
}
