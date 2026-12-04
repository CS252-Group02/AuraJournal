import { api, API_URL, getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { createTranscriptionSession } from './transcriptionSession.js';
import { createAudioUpload } from './audioUpload.js';
import { readPreferences } from '../settings/preferences.js';

const transcriptionPath = import.meta.env.VITE_RECORD_TRANSCRIPTION_PATH?.trim() || '/api/transcriptions/live';
const liveTranscriptionEnabled = import.meta.env.VITE_RECORD_LIVE_TRANSCRIPTION_ENABLED?.trim().toLowerCase() !== 'false';
const proofreadPath = import.meta.env.VITE_RECORD_PROOFREAD_PATH || '';
const idempotentSaveAvailable = import.meta.env.VITE_RECORD_IDEMPOTENT_SAVE === 'true';
function backendUrl(path) {
  if (!path.startsWith('/api/') || path.includes('?') || path.includes('#')) throw new Error('Invalid Record backend path.');
  return `${API_URL}${path}`;
}

export const recordServices = {
  transcriptionAvailable: liveTranscriptionEnabled,
  uploadAvailable: true,
  uploadAudio: createAudioUpload({ apiUrl: API_URL, getAuthEpoch, subscribeAuthChanges }),
  proofreadAvailable: Boolean(proofreadPath),
  proofreadEnabled: () => readPreferences().proofread,
  idempotentSaveAvailable,
  getAuthEpoch,
  subscribeAuthChanges,
  unauthorized() { window.dispatchEvent(new Event('aurajournal:unauthorized')); },
  createSession(callbacks) {
    const session = createTranscriptionSession({ ...callbacks, url: backendUrl(transcriptionPath).replace(/^http/, 'ws') });
    return { ...session, async open() {
      try { return await session.open(); }
      catch (failure) {
        // A rejected browser WS handshake does not expose its HTTP status.
        // Distinguish an expired account from an ordinary connection failure.
        if (failure.name !== 'AbortError') {
          try { await api('/api/auth/me'); }
          catch (error) { if (error.status === 401) recordServices.unauthorized(); }
        }
        throw failure;
      }
    } };
  },
  proofread(content, { signal }) {
    backendUrl(proofreadPath);
    return api(proofreadPath, { method: 'POST', body: { content }, signal });
  },
  save(content, { signal, idempotencyKey }) {
    return api('/api/entries', { method: 'POST', body: { content }, signal,
      ...(idempotentSaveAvailable ? { idempotencyKey } : {}) });
  },
};
