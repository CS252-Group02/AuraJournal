import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/Auth.jsx';
import { shouldGuardLink } from '../components/layout/navigation.js';
import { useJournalNavigationGuard } from '../features/journal/useJournalNavigationGuard.js';
import RecordButton from '../features/record/RecordButton.jsx';
import RecordedJournalReview from '../features/record/RecordedJournalReview.jsx';
import RecordingDraftRecovery from '../features/record/RecordingDraftRecovery.jsx';
import TranscriptView from '../features/record/TranscriptView.jsx';
import { recordServices } from '../features/record/recordServices.js';
import { isRecordingDraftId, recordingDraftId } from '../features/record/recordingDrafts.js';
import { useRecordFlow } from '../features/record/useRecordFlow.js';
import ScenicBackdrop from '../features/scenic-record/ScenicBackdrop.jsx';
import { createScenicAudioController } from '../features/scenic-record/scenicAudio.js';
import { SCENIC_THEMES, getScenicTheme } from '../features/scenic-record/scenicThemes.js';
import { usePreferences } from '../features/settings/usePreferences.js';

const DEFAULT_MUSIC_VOLUME = 0.45;

const PHASE_STATUS = {
  ready: 'Press record and start talking',
  connecting: 'Connecting…',
  recording: 'Recording · transcript updates as you talk',
  finalizing: 'Finishing your recording…',
  transcribing: 'Transcribing your recording…',
  proofreading: 'Proofreading your words…',
  error: 'Recording stopped',
};

function ScenicRecordContent({ userId, services = recordServices }) {
  const model = useRecordFlow(services);
  const [preferences] = usePreferences();
  const [params, setParams] = useSearchParams();
  const location = useLocation();

  const theme = getScenicTheme(params.get('theme'));
  const reducedMotion = preferences.motion === 'reduced';
  const live = model.phase === 'recording';
  const isDucking = ['connecting', 'recording', 'finalizing'].includes(model.phase);

  const requestedDraft = params.get('draft');
  const recovered = !model.takeId && isRecordingDraftId(requestedDraft);
  const draftId = recovered ? requestedDraft : model.takeId ? recordingDraftId(model.takeId) : null;
  const reviewing = recovered || Boolean(model.draftClaimed || (model.phase === 'review' && !model.reviewPending));

  const audioRef = useRef(null);
  const initialThemeRef = useRef(theme.id);
  const volumeRef = useRef(DEFAULT_MUSIC_VOLUME);
  const mutedRef = useRef(false);
  const duckedRef = useRef(isDucking);

  const [audioSupported, setAudioSupported] = useState(true);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(DEFAULT_MUSIC_VOLUME);

  volumeRef.current = audioVolume;
  mutedRef.current = audioMuted;
  duckedRef.current = isDucking;

  useEffect(() => {
    const controller = createScenicAudioController({
      themeId: initialThemeRef.current,
      volume: volumeRef.current,
      muted: mutedRef.current,
      ducked: duckedRef.current,
    });
    audioRef.current = controller;
    setAudioSupported(controller.getState().supported);
    return () => {
      controller.dispose();
      if (audioRef.current === controller) audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.switchTheme(theme.id);
  }, [theme.id]);

  useEffect(() => {
    audioRef.current?.setDucked(isDucking);
  }, [isDucking]);

  useLayoutEffect(() => {
    if (reviewing && draftId && requestedDraft !== draftId) {
      const next = new URLSearchParams(params);
      next.set('draft', draftId);
      setParams(next, { replace: true, state: location.state });
    }
  }, [reviewing, draftId, requestedDraft]);

  function confirmDiscard() {
    if (!model.hasUnsavedWork) return true;
    const message = model.phase === 'recording'
      ? 'Stop recording and discard this take and its transcript?'
      : model.phase === 'connecting' ? 'Cancel this recording request?'
        : 'Discard this take and unfinished transcript? Your audio and text will be lost.';
    return window.confirm(message);
  }

  useJournalNavigationGuard(confirmDiscard, model.hasUnsavedWork, { enabled: !reviewing });

  function protectNavigation(event) {
    if (reviewing) return;
    const link = event.target.closest?.('a[href]');
    if (shouldGuardLink(event, link, window.location) && !confirmDiscard()) {
      event.preventDefault();
    }
  }

  function reset() {
    if (!confirmDiscard()) return;
    model.flow.reset();
  }

  function resetReview() {
    model.flow.reset();
    const next = new URLSearchParams(params);
    next.delete('draft');
    setParams(next, { replace: true, state: location.state });
  }

  function selectTheme(nextThemeId) {
    const resolved = getScenicTheme(nextThemeId);
    const next = new URLSearchParams(params);
    next.set('theme', resolved.id);
    setParams(next, { replace: true, state: location.state });
    audioRef.current?.switchTheme(resolved.id);
  }

  const soundActive = audioPlaying && !audioMuted;

  function toggleMusic() {
    const controller = audioRef.current;
    if (!controller) return;
    if (soundActive) {
      controller.stop();
      setAudioPlaying(false);
      return;
    }
    const targetVolume = audioVolume > 0 ? audioVolume : DEFAULT_MUSIC_VOLUME;
    if (audioVolume === 0) setAudioVolume(targetVolume);
    controller.setVolume(targetVolume);
    controller.setMuted(false);
    controller.setDucked(isDucking);
    const nextState = controller.start(theme.id);
    setAudioMuted(false);
    setAudioPlaying(nextState.playing);
  }

  function handleVolumeChange(event) {
    const nextVolume = Number(event.target.value);
    setAudioVolume(nextVolume);
    const controller = audioRef.current;
    if (!controller) return;
    controller.setVolume(nextVolume);
    if (nextVolume === 0) {
      controller.setMuted(true);
      setAudioMuted(true);
    } else if (audioMuted) {
      controller.setMuted(false);
      setAudioMuted(false);
    }
  }

  const status = PHASE_STATUS[model.phase] || '';

  const topbar = (
    <header className="scenic-topbar" aria-label="Scenic recording controls">
      <div className="scenic-topbar-left">
        <Link className="scenic-back" to="/record" state={location.state}>
          ← Back to Book
        </Link>
      </div>

      {!reviewing && (
        <div className="scenic-topbar-center">
          <div className="scenic-theme-pills" role="group" aria-label="Scenic atmosphere">
            {SCENIC_THEMES.map((item) => {
              const active = item.id === theme.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`scenic-theme-pill${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => selectTheme(item.id)}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="scenic-topbar-right">
        <div className="scenic-audio-controls">
          <button
            type="button"
            className={`scenic-music-toggle${soundActive ? ' is-playing' : ''}`}
            aria-pressed={soundActive}
            disabled={!audioSupported}
            onClick={toggleMusic}
          >
            {soundActive ? 'Pause' : 'Play'} · {theme.musicLabel}
          </button>

          <label className="scenic-volume">
            <span className="visually-hidden">Ambient music volume</span>
            <input
              type="range"
              className="scenic-volume-slider"
              min="0"
              max="1"
              step="0.05"
              value={audioMuted ? 0 : audioVolume}
              disabled={!audioSupported}
              aria-label="Ambient music volume"
              onChange={handleVolumeChange}
            />
          </label>

          {soundActive && isDucking && (
            <span className="scenic-duck-badge" role="status">
              Listening softly
            </span>
          )}
        </div>
      </div>
    </header>
  );

  return (
    <div
      className="scenic-record"
      data-scenic-theme={theme.id}
      data-record-phase={model.phase}
      onClickCapture={protectNavigation}
    >
      <ScenicBackdrop
        themeId={theme.id}
        isRecording={!reviewing && live}
        reducedMotion={reducedMotion}
      />

      {topbar}

      {reviewing ? (
        <div className="scenic-review-sheet">
          <RecordedJournalReview
            key={draftId}
            userId={userId}
            draftId={draftId}
            model={model}
            recovered={recovered}
            onReset={resetReview}
          />
        </div>
      ) : (
        <main className="scenic-dock" aria-label={`Scenic record journal — ${theme.name}`}>
          <h1 className="visually-hidden">Record a scenic journal — {theme.name}</h1>
          <div className="scenic-dock-controls">
            <RecordButton model={model} onReset={reset} />
            {model.phase === 'ready' && <RecordingDraftRecovery userId={userId} />}
          </div>
          <div className="scenic-dock-transcript">
            <div className="scenic-dock-header">
              <span>{live ? 'Live transcript' : theme.name}</span>
              <span className="scenic-dock-status">{status}</span>
            </div>
            <TranscriptView model={model} />
          </div>
        </main>
      )}
    </div>
  );
}

export default function ScenicRecordPage(props) {
  const { user } = useAuth();
  return <ScenicRecordContent key={user.id} userId={user.id} {...props} />;
}
