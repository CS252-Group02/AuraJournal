import { api, getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { createMemoryImageLoader, MEMORY_POLL_INTERVAL, MEMORY_POLL_WINDOW } from '../pixelMemories/pixelMemoriesApi.js';
import { GENERATION_STATES, validMemoryImage } from '../pixelMemories/pixelMemoriesModel.js';

// Reading artwork must never submit or retry a generation job.
export function createEntryArtworkLoader({ onChange, request = api, createImageLoader = createMemoryImageLoader,
  subscribe = subscribeAuthChanges, getEpoch = getAuthEpoch, visibility = globalThis.document,
  focus = globalThis.window, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let running = false, id, epoch, sequence = 0, controller, poll, deadline, timeout, unsubscribe;
  const visible = () => visibility?.visibilityState !== 'hidden';
  const image = createImageLoader({ onChange });
  function pause() {
    ++sequence;
    controller?.abort(); controller = undefined;
    clearTimer(poll); clearTimer(deadline); clearTimer(timeout);
    image.cancel();
  }
  function cancel() {
    running = false; pause(); unsubscribe?.(); unsubscribe = undefined;
    visibility?.removeEventListener('visibilitychange', visibilityChanged);
    focus?.removeEventListener('focus', focused);
  }
  async function read(expires) {
    if (!running || !visible() || epoch !== getEpoch()) return;
    clearTimer(poll);
    const token = ++sequence, pending = new AbortController(); controller = pending;
    const active = () => running && token === sequence && !pending.signal.aborted && epoch === getEpoch() && visible();
    timeout = setTimer(() => {
      if (!active()) return;
      pause(); onChange({ status: 'error', error: 'Artwork request timed out. Try again.' });
    }, 30000);
    try {
      const result = await request(`/api/entries/${id}/pixel-art/status`, { signal: pending.signal, cache: 'no-store' });
      if (!active()) return;
      const status = result?.generation?.status;
      if (result?.entry_id !== id || !GENERATION_STATES.includes(status) ||
          (result.image != null && !validMemoryImage(result)) || (status === 'ready' && !result.image)) {
        throw new Error('Invalid artwork metadata');
      }
      clearTimer(timeout); clearTimer(deadline);
      if (status === 'ready') {
        await image.load(result.image.content_url);
      } else {
        onChange({ status, generation: result.generation, requestable: result.requestable === true });
        if (['pending', 'processing'].includes(status)) {
          const remaining = expires - now();
          if (remaining <= 0) onChange({ status, generation: result.generation, windowExpired: true });
          else {
            if (remaining > MEMORY_POLL_INTERVAL) poll = setTimer(() => read(expires), MEMORY_POLL_INTERVAL);
            deadline = setTimer(() => {
              // The deadline also bounds a subsequent in-flight status read.
              if (!running || !visible() || epoch !== getEpoch()) return;
              pause(); onChange({ status, generation: result.generation, windowExpired: true });
            }, remaining);
          }
        }
      }
    } catch (error) {
      if (active()) {
        pause();
        onChange({ status: error.status === 401 ? 'expired' : 'error', error: 'Could not load artwork. Try again.' });
      }
    } finally {
      if (token === sequence) clearTimer(timeout);
    }
  }
  function refresh() {
    if (!running || !visible() || epoch !== getEpoch()) return;
    pause(); onChange({ status: 'loading' });
    return read(now() + MEMORY_POLL_WINDOW);
  }
  function focused() { if (visible()) refresh(); }
  function visibilityChanged() { if (visible()) refresh(); else { pause(); onChange({ status: 'loading' }); } }
  function load(entryId) {
    cancel(); id = entryId; epoch = getEpoch(); running = true;
    unsubscribe = subscribe(() => { cancel(); onChange({ status: 'expired' }); });
    visibility?.addEventListener('visibilitychange', visibilityChanged);
    focus?.addEventListener('focus', focused);
    return refresh();
  }
  return { load, refresh, cancel, unavailable: image.unavailable };
}
