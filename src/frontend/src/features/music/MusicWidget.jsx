import { useEffect, useRef, useState } from 'react';
import { MOOD_TRACKS } from './musicCatalog.js';
import { useMusic } from './MusicContext.jsx';

const BAR_CLASS_NAMES = ['bar-1', 'bar-2', 'bar-3', 'bar-4', 'bar-5'];

export default function MusicWidget() {
  const music = useMusic();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }
    function onPointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  if (!music) return null;

  const { state, preferences, manualLevel, togglePlay, setVolume, setMuted, setAutoMood, setManualLevel } = music;
  const track = state.track;
  const isPlaying = state.playing;
  const statusText = state.suspended
    ? 'Paused (mic)'
    : state.autoplayBlocked && !state.userPaused
      ? 'Tap to play'
      : isPlaying
        ? track.moodLabel
        : 'Paused';

  return (
    <div
      ref={rootRef}
      className={`music-widget${isPlaying ? ' is-playing' : ''}${open ? ' is-open' : ''}`}
      data-mood-level={track.level}
      style={{ '--eq-speed': track.barSpeed }}
    >
      <div className="music-pill" role="region" aria-label="Background music player">
        <button
          type="button"
          className="music-toggle-btn"
          data-music-toggle="true"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause background music' : 'Play background music'}
          aria-pressed={isPlaying}
          title={isPlaying ? 'Pause music' : 'Play music'}
        >
          {isPlaying ? (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <rect x="3" y="2.5" width="3.5" height="11" rx="1" fill="currentColor" />
              <rect x="9.5" y="2.5" width="3.5" height="11" rx="1" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M4 2.75a.6.6 0 0 1 .92-.5l8.1 5.25a.6.6 0 0 1 0 1l-8.1 5.25a.6.6 0 0 1-.92-.5V2.75Z" fill="currentColor" />
            </svg>
          )}
        </button>

        <span className="music-eq" aria-hidden="true">
          {BAR_CLASS_NAMES.map((cls) => (
            <span key={cls} className={`music-eq-bar ${cls}`} />
          ))}
        </span>

        <button
          type="button"
          className="music-meta-btn"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-controls="music-widget-popover"
          aria-label={`Music controls — ${track.title}, ${statusText}`}
        >
          <span className="music-mood-text">{statusText}</span>
          <svg className="music-chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {open && (
        <div
          id="music-widget-popover"
          className="music-popover"
          role="dialog"
          aria-label="Music settings"
        >
          <div className="music-popover-head">
            <div>
              <strong className="music-track-title">{track.title}</strong>
              <p className="music-track-sub">{track.moodLabel} · Level {track.level}/5 · {track.artist}</p>
            </div>
            <button
              type="button"
              className="music-mute-btn"
              onClick={() => setMuted(!preferences.muted)}
              aria-label={preferences.muted ? 'Unmute music' : 'Mute music'}
              aria-pressed={preferences.muted}
            >
              {preferences.muted ? 'Muted' : 'Sound'}
            </button>
          </div>

          <label className="music-volume-row">
            <span>Volume</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={preferences.muted ? 0 : preferences.volume}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (preferences.muted && value > 0) setMuted(false);
                setVolume(value);
              }}
              aria-label="Music volume"
            />
          </label>

          <div className="music-levels-row">
            <div className="music-levels-head">
              <span>Mood track</span>
              {manualLevel !== null && (
                <button type="button" className="music-link-btn" onClick={() => setManualLevel(null)}>
                  Use auto
                </button>
              )}
            </div>
            <div className="music-level-buttons" role="group" aria-label="Choose mood music level">
              {MOOD_TRACKS.map((item) => {
                const active = track.level === item.level;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`music-level-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    title={`${item.level} · ${item.moodLabel} (${item.title})`}
                    onClick={() => setManualLevel(item.level)}
                  >
                    {item.level}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="music-auto-row">
            <span>Auto match journal mood</span>
            <button
              type="button"
              role="switch"
              className="music-switch"
              aria-checked={preferences.autoMood}
              onClick={() => setAutoMood(!preferences.autoMood)}
            >
              <span aria-hidden="true" />
            </button>
          </label>

          {state.error && <p className="music-error" role="alert">{state.error}</p>}
        </div>
      )}
    </div>
  );
}
