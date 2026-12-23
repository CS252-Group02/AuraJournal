import { useEffect, useRef, useState } from 'react';
import { api, subscribeAuthChanges } from '../../lib/api.js';
import { journalChanged } from './journalChanges.js';

const LIMIT = 4;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const photoPath = (entryId, id) => `/api/entries/${encodeURIComponent(entryId)}/photos/${encodeURIComponent(id)}`;

function usePhotoUrl(path, revision) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const request = new AbortController();
    let objectUrl;
    function clear() {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    setResult(null);
    api(path, { photoResponse: true, signal: request.signal, cache: 'no-store' }).then(blob => {
      if (request.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setResult({ path, revision, url: objectUrl });
    }).catch(() => {
      if (!request.signal.aborted) setResult({ path, revision, url: '' });
    });
    const unsubscribe = subscribeAuthChanges(() => { clear(); setResult(null); });
    return () => { unsubscribe(); clear(); };
  }, [path, revision]);
  return result?.path === path && result.revision === revision ? result.url : null;
}

export function JournalPhotoThumbnail({ entryId, photo, fallback }) {
  const target = useRef(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!globalThis.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: '200px' });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, []);
  const url = usePhotoUrl(visible ? `${photoPath(entryId, photo.id)}/thumbnail` : null, photo.revision);
  return <div className="journal-photo-thumbnail" ref={target}>{url ? <img src={url} alt="" /> : url === '' ? fallback : null}</div>;
}

function SavedPhoto({ entryId, photo, number, busy, onChoose, onRemove }) {
  const url = usePhotoUrl(`${photoPath(entryId, photo.id)}/content`, photo.revision);
  return <li>
    {url && <img src={url} alt={`Journal photo ${number}`} />}
    {url === '' && <p role="status">Photo unavailable</p>}
    <div className="book-actions">
      <label className="aj-btn aj-btn-outline">Replace
        <input className="visually-hidden" type="file" accept={TYPES.join(',')} disabled={busy}
          aria-label={`Replace photo ${number}`} onChange={event => onChoose(event, photo.id)} />
      </label>
      <button className="aj-btn aj-btn-quiet" type="button" disabled={busy}
        aria-label={`Remove photo ${number}`} onClick={() => onRemove(photo.id)}>Remove</button>
      {url && <a className="aj-btn aj-btn-quiet" href={url} download={`journal-photo-${number}.jpg`}>Download</a>}
    </div>
  </li>;
}

function PreviewPhoto({ file, error }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return <li>
    {url && <img src={url} alt="Photo preview" />}
    {error && <p className="aj-error" role="alert">{error}</p>}
  </li>;
}

export default function JournalPhotos({ entryId, photos = [], reload }) {
  const [pending, setPending] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  useEffect(() => {
    const unsubscribe = subscribeAuthChanges(() => request.current?.abort());
    return () => { unsubscribe(); request.current?.abort(); };
  }, []);

  function choose(event, replaceId) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;
    if (files.length > (replaceId ? 1 : LIMIT - photos.length)) {
      setError('A journal can have up to four photos.');
      return;
    }
    if (files.some(file => !TYPES.includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError('Choose JPEG, PNG, or WebP photos up to 5 MB each.');
      return;
    }
    setError('');
    setPending(files.map(file => ({ file, id: replaceId || crypto.randomUUID(), replace: Boolean(replaceId) })));
  }

  async function mutate(removeId) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setBusy(true);
    setError('');
    try {
      if (removeId) {
        await api(photoPath(entryId, removeId), { method: 'DELETE', signal });
      } else {
        const failed = [];
        for (const item of pending) {
          try {
            await api(photoPath(entryId, item.id), {
              method: item.replace ? 'PATCH' : 'POST', photoUpload: item.file, signal,
            });
          } catch (failure) {
            if (signal.aborted) return;
            failed.push({ ...item, error: failure.message });
          }
        }
        setPending(failed);
      }
      journalChanged();
      await reload();
    } catch (failure) {
      if (!signal.aborted) setError(failure.message);
    } finally {
      request.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  return <section className="journal-photos" aria-label="Personal photos">
    {photos.length > 0 && <ul className="journal-photo-grid">{photos.map((photo, index) =>
      <SavedPhoto key={photo.id} entryId={entryId} photo={photo} number={index + 1} busy={busy || pending.length > 0}
        onChoose={choose} onRemove={id => {
          if (window.confirm('Remove this photo?')) mutate(id);
        }} />)}</ul>}
    {pending.length > 0 && <ul className="journal-photo-grid">{pending.map(item =>
      <PreviewPhoto key={item.id} file={item.file} error={item.error} />)}</ul>}
    <div className="book-actions">
      {pending.length > 0 ? <>
        <button className="aj-btn" type="button" disabled={busy} onClick={() => mutate()}>
          {busy ? 'Saving…' : pending.some(item => item.error) ? 'Retry photos' : 'Save photos'}
        </button>
        <button className="aj-btn aj-btn-quiet" type="button" disabled={busy} onClick={() => setPending([])}>Cancel</button>
      </> : photos.length < LIMIT && <label className="aj-btn aj-btn-outline">Add photos
        <input className="visually-hidden" type="file" accept={TYPES.join(',')} multiple disabled={busy} onChange={choose} />
      </label>}
    </div>
    {error && <p className="aj-error" role="alert">{error}</p>}
  </section>;
}
