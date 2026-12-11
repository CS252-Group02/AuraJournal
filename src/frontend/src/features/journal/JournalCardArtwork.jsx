import { useEffect, useRef, useState } from 'react';
import { api, subscribeAuthChanges } from '../../lib/api.js';
import { createMemoryImageLoader } from '../pixelMemories/pixelMemoriesApi.js';

export default function JournalCardArtwork({ entryId }) {
  const frame = useRef(null);
  const imageLoader = useRef(null);
  const [state, setState] = useState({ status: 'idle' });

  useEffect(() => {
    const controller = new AbortController();
    const loader = createMemoryImageLoader({ onChange: setState });
    imageLoader.current = loader;
    const unsubscribe = subscribeAuthChanges(() => {
      controller.abort();
      loader.cancel();
      imageLoader.current = null;
      setState({ status: 'expired' });
    });
    let started = false;
    async function load() {
      if (started || controller.signal.aborted) return;
      started = true;
      setState({ status: 'loading' });
      try {
        const result = await api(`/api/entries/${entryId}/pixel-art/status`, {
          signal: controller.signal, cache: 'no-store',
        });
        if (controller.signal.aborted) return;
        const path = `/api/entries/${entryId}/pixel-art/content`;
        if (result?.entry_id === entryId && result.image?.content_url === path) {
          await loader.load(path);
        } else {
          setState({ status: 'empty' });
        }
      } catch {
        if (!controller.signal.aborted) setState({ status: 'error' });
      }
    }
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    }, { rootMargin: '128px' });
    if (observer) observer.observe(frame.current);
    else load();
    return () => {
      observer?.disconnect();
      controller.abort();
      unsubscribe();
      loader.cancel();
    };
  }, [entryId]);

  return <div ref={frame} className="journal-card-artwork" data-state={state.status}>
    {state.status === 'ready'
      ? <img src={state.url} width={128} height={128} alt="Pixel-art memory"
          onError={() => imageLoader.current?.unavailable(state.url)} />
      : <span className="visually-hidden">{state.status === 'loading' ? 'Loading artwork' : 'Artwork unavailable'}</span>}
  </div>;
}
