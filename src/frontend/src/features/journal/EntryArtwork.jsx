import { useEffect, useRef, useState } from 'react';
import { createEntryArtworkLoader } from './entryArtwork.js';
import { generationLabel } from '../pixelMemories/pixelMemoriesModel.js';

export default function EntryArtwork({ entryId, title }) {
  const [state, setState] = useState({ status: 'loading' });
  const loader = useRef(null);
  useEffect(() => {
    const current = createEntryArtworkLoader({ onChange: setState });
    loader.current = current;
    current.load(entryId);
    return () => { current.cancel(); loader.current = null; };
  }, [entryId]);
  if (['not_requested', 'expired'].includes(state.status)) return null;
  const retry = state.status === 'error' || state.status === 'failed' || state.status === 'unavailable' || state.windowExpired;
  return <figure className="entry-artwork" aria-label="Generated journal artwork">
    {state.status === 'ready' ? <>
      <img src={state.url} width={256} height={256} alt={`Generated pixel illustration for ${title}`}
        onError={() => loader.current?.unavailable(state.url)} />
      <figcaption>AI-generated illustration</figcaption>
    </> : <p role="status">{state.status === 'loading' ? 'Loading artwork…'
      : state.error || generationLabel(state.generation || { status: state.status })}</p>}
    {retry && <button type="button" className="aj-btn aj-btn-quiet" onClick={() => loader.current?.refresh()}>
      Refresh artwork status
    </button>}
  </figure>;
}
