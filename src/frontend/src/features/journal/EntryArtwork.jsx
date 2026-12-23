import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, subscribeAuthChanges } from '../../lib/api.js';
import { createEntryArtworkLoader } from './entryArtwork.js';
import { generationLabel } from '../pixelMemories/pixelMemoriesModel.js';

export default function EntryArtwork({ entryId, title }) {
  const [state, setState] = useState({ status: 'loading' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const loader = useRef(null);
  const action = useRef(null);
  useEffect(() => {
    const current = createEntryArtworkLoader({ onChange: setState });
    loader.current = current;
    current.load(entryId);
    const unsubscribe = subscribeAuthChanges(() => action.current?.abort());
    return () => { current.cancel(); loader.current = null; action.current?.abort(); unsubscribe(); };
  }, [entryId]);
  async function queue(kind) {
    if (action.current) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(true); setError('');
    try {
      await api(`/api/entries/${entryId}/pixel-art/${kind}`, { method: 'POST', body: {}, signal: controller.signal });
      await loader.current?.refresh();
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      action.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  if (state.status === 'expired' || (state.status === 'not_requested' && !state.requestable)) return null;
  const retry = state.status === 'error' || state.status === 'failed' || state.status === 'unavailable' || state.windowExpired;
  return <figure className="entry-artwork" aria-label="Generated journal artwork">
    {state.status === 'ready' ? <>
      <img src={state.url} width={256} height={256} alt={`Generated pixel illustration for ${title}`}
        onError={() => loader.current?.unavailable(state.url)} />
      <figcaption>AI-generated illustration</figcaption>
    </> : state.status !== 'not_requested' && <p role="status">{state.status === 'loading' ? 'Loading artwork…'
      : state.error || generationLabel(state.generation || { status: state.status })}</p>}
    {state.requestable && <div className="book-actions">
      <button type="button" className="aj-btn aj-btn-outline" disabled={busy} onClick={() => queue('request')}>
        {busy ? 'Queuing…' : 'Generate pixel art'}
      </button>
      <span className="bk-fine">Uses journal text for AI artwork. <Link to="/privacy">Privacy</Link></span>
    </div>}
    {state.generation?.retryable && <button type="button" className="aj-btn aj-btn-outline"
      disabled={busy} onClick={() => queue('retry')}>Retry artwork</button>}
    {error && <p role="alert" className="aj-error">{error}</p>}
    {retry && <button type="button" className="aj-btn aj-btn-quiet" onClick={() => loader.current?.refresh()}>
      Refresh artwork status
    </button>}
  </figure>;
}
