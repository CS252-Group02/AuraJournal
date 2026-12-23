import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import { LivingMemoirApp } from '../features/memoir/LivingMemoirApp.tsx';
import { deleteMemoirTitle, generateMemoirChapterTitles, loadMemoir, persistMemoirTitle } from '../features/memoir/memoirApi.ts';
import { StorybookPrompt } from '../features/memoir/StorybookPrompt.tsx';
import AnnualRecapBook from '../features/recap/AnnualRecapBook.jsx';
import { personalizeWriterPersona } from '../features/recap/recapApi.js';
import { usePreferences } from '../features/settings/usePreferences.js';
import { api } from '../lib/api.js';

import { useAuth } from '../auth/Auth.jsx';
import { loadMemoirProgress, restartMemoirJourney, saveMemoirProgress } from '../features/memoir/memoirProgress.ts';

export default function AnnualRecapPage() {
  const { user } = useAuth();
  const { year } = useParams();
  return <AnnualRecapPageSession key={JSON.stringify([user?.id, year])} userId={user?.id} />;
}

function AnnualRecapPageSession({ userId }) {
  const { year: yearParam } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [preferences] = usePreferences();

  const year = yearParam || String(new Date().getFullYear());
  const numericYear = Number(year);
  const reducedMotion = preferences?.motion === 'reduced';

  const fromJourneyAtEntryRef = useRef(Boolean(location.state?.fromJourney));
  const progressAtEntryRef = useRef(loadMemoirProgress(userId, numericYear));
  const [promptOpen, setPromptOpen] = useState(() =>
    fromJourneyAtEntryRef.current && Boolean(progressAtEntryRef.current)
  );
  const [recapAutoPlay, setRecapAutoPlay] = useState(() =>
    progressAtEntryRef.current?.mode === 'recap' && progressAtEntryRef.current.recapSpread > 0
  );
  const [storybookAction, setStorybookAction] = useState('continue');
  const [returnSpread, setReturnSpread] = useState(() => progressAtEntryRef.current?.recapSpread ?? 0);
  const [returnElapsedMs, setReturnElapsedMs] = useState(() => progressAtEntryRef.current?.recapElapsedMs ?? 0);
  const [restartError, setRestartError] = useState('');
  const [restartPending, setRestartPending] = useState(false);
  const personaRequestKeyRef = useRef(null);
  // Consume the home-page intent once so later navigation does not replay it.
  useEffect(() => {
    if (location.state?.fromJourney) navigate(location.pathname, { replace: true });
  }, [location.pathname, location.state, navigate]);
  const [mode, setMode] = useState(() =>
    progressAtEntryRef.current?.mode === 'storybook' ? 'storybook' : 'recap'
  );
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [memoirState, setMemoirState] = useState({ status: 'idle', data: null, error: null });
  const memoirAbortRef = useRef(null);
  const progress = loadMemoirProgress(userId, numericYear);
  const hasBoundBook = Boolean(progress?.bookBound || memoirState.data?.savedTitle);
  const hasStorybook = hasBoundBook;
  const storyCompleted = Boolean(progress?.storyCompleted);

  const loadRecap = useCallback(
    (signal) => {
      setState({ status: 'loading', data: null, error: null });
      const tzOffset = -new Date().getTimezoneOffset();
      const path = `/api/recap/annual?year=${encodeURIComponent(year)}&tz_offset_minutes=${tzOffset}`;
      return api(path, { signal })
        .then((data) => {
          if (!signal?.aborted) {
            setState({ status: 'ready', data, error: null });
          }
        })
        .catch((err) => {
          if (signal?.aborted || err?.name === 'AbortError') return;
          setState({
            status: 'error',
            data: null,
            error: err?.message || 'Could not load your annual recap.',
          });
        });
    },
    [year]
  );

  useEffect(() => {
    memoirAbortRef.current?.abort();
    if (!progressAtEntryRef.current) {
      setMode('recap');
      setReturnSpread(0);
      setRecapAutoPlay(false);
      setReturnElapsedMs(0);
      saveMemoirProgress(userId, numericYear, { mode: 'recap', recapSpread: 0, recapElapsedMs: 0 });
    }
    setMemoirState({ status: 'idle', data: null, error: null });
    const controller = new AbortController();
    loadRecap(controller.signal);
    return () => {
      controller.abort();
      memoirAbortRef.current?.abort();
    };
  }, [loadRecap, userId, numericYear]);

  useEffect(() => {
    const data = state.data;
    if (state.status !== 'ready' || !data || data.totalPages === 0 || data.writerPersona?.source === 'groq') return;
    const categoryKey = (data.categories ?? []).map(({ id, percent }) => id + ':' + percent).join('|');
    const requestKey = [userId, numericYear, categoryKey].join(':');
    if (personaRequestKeyRef.current === requestKey) return;
    personaRequestKeyRef.current = requestKey;
    personalizeWriterPersona(numericYear)
      .then((persona) => {
        if (persona?.title && persona?.description) {
          setState((prev) => prev.status === 'ready' && prev.data
            ? { ...prev, data: { ...prev.data, writerPersona: persona } }
            : prev);
        }
      })
      .catch(() => {});
  }, [state.status, state.data, userId, numericYear]);

  const handleClose = useCallback(() => {
    navigate(location.state?.from || '/');
  }, [navigate, location.state]);

  const startStorybookLoad = useCallback((action = 'continue') => {
    memoirAbortRef.current?.abort();
    const controller = new AbortController();
    memoirAbortRef.current = controller;
    setRecapAutoPlay(false);
    setStorybookAction(action);
    setPromptOpen(false);
    setMode('storybook');
    setMemoirState({ status: 'loading', data: null, error: null });

    loadMemoir(numericYear, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setMemoirState({ status: 'ready', data, error: null });
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') return;
        setMemoirState({
          status: 'error',
          data: null,
          error: err?.message || 'Could not open your living storybook.',
        });
      });
  }, [numericYear]);

  useEffect(() => {
    if (fromJourneyAtEntryRef.current || progressAtEntryRef.current?.mode !== 'storybook') return;
    startStorybookLoad(progressAtEntryRef.current.storyCompleted ? 'review' : 'continue');
  }, [startStorybookLoad]);

  const handlePromptContinue = useCallback(() => {
    const saved = loadMemoirProgress(userId, numericYear);
    if (saved?.mode === 'recap') {
      setPromptOpen(false);
      setMode('recap');
      setReturnSpread(saved.recapSpread);
      setReturnElapsedMs(saved.recapElapsedMs);
      setRecapAutoPlay(true);
      return;
    }
    startStorybookLoad(storyCompleted ? 'review' : 'continue');
  }, [numericYear, startStorybookLoad, storyCompleted, userId]);

  const handlePromptRestart = useCallback(async () => {
    setRestartPending(true);
    setRestartError('');
    try {
      await deleteMemoirTitle(numericYear);
      restartMemoirJourney(userId, numericYear);
      setPromptOpen(false);
      setMode('recap');
      setReturnSpread(0);
      setReturnElapsedMs(0);
      setRecapAutoPlay(false);
    } catch {
      setRestartError('Could not restart your journey. Try again.');
    } finally {
      setRestartPending(false);
    }
  }, [userId, numericYear]);

  const handleBackToRecap = useCallback(() => {
    saveMemoirProgress(userId, numericYear, { mode: 'recap', recapSpread: 4, recapElapsedMs: 0 });
    memoirAbortRef.current?.abort();
    setReturnSpread(4);
    setReturnElapsedMs(0);
    setMode('recap');
    setRecapAutoPlay(true);
  }, [userId, numericYear]);

  const handleGenerateChapterTitles = useCallback(
    (signal) => generateMemoirChapterTitles(numericYear, { signal }),
    [numericYear]
  );

  if (promptOpen) {
    return (
      <StorybookPrompt
        year={numericYear}
        resumeMode={progress?.mode ?? 'recap'}
        hasStorybook={hasStorybook}
        storyCompleted={storyCompleted}
        onContinue={handlePromptContinue}
        onRestart={handlePromptRestart}
        restartError={restartError}
        restartPending={restartPending}
      />
    );
  }

  if (mode === 'storybook') {
    if (memoirState.status === 'loading' || memoirState.status === 'idle') {
      return (
        <div className="lm-app-shell">
          <StatePanel
            icon="✦"
            title={`Gathering your ${year} storybook…`}
            action={
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="aj-btn aj-btn-outline" onClick={handleClose}>
                  Back to Journey
                </button>
                <button type="button" className="aj-btn aj-btn-outline" onClick={handleBackToRecap}>
                  Back to Recap
                </button>
              </div>
            }
          >
            Weaving your chapters, trails, and keepsakes.
          </StatePanel>
        </div>
      );
    }

    if (memoirState.status === 'error') {
      return (
        <div className="lm-app-shell">
          <StatePanel
            icon="⚠"
            tone="error"
            role="alert"
            title="Couldn't open your storybook"
            action={
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="aj-btn" onClick={() => startStorybookLoad(storybookAction)}>
                  Try again
                </button>
                <button type="button" className="aj-btn aj-btn-outline" onClick={handleClose}>
                  Back to Journey
                </button>
                <button type="button" className="aj-btn aj-btn-outline" onClick={handleBackToRecap}>
                  Back to Recap
                </button>
              </div>
            }
          >
            {memoirState.error}
          </StatePanel>
        </div>
      );
    }

    return (
      <LivingMemoirApp userId={userId}
        recapData={memoirState.data.recap}
        chapters={memoirState.data.chapters}
        chapterTitlesSource={memoirState.data.chapterTitlesSource}
        initialTitle={memoirState.data.savedTitle}
        initialStage="creation"
        reducedMotion={reducedMotion}
        onPersistTitle={(title) => persistMemoirTitle(numericYear, title)}
        onGenerateChapterTitles={handleGenerateChapterTitles}
        onBackToRecap={handleBackToRecap}
        onClose={handleClose}
      />
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="aj-recap">
        <StatePanel
          icon="✦"
          title={`Opening your ${year} recap…`}
          action={
            <button type="button" className="aj-btn aj-btn-outline" onClick={handleClose}>
              Back to Journey
            </button>
          }
        >
          Gathering your pages, rhythm, and keepsakes.
        </StatePanel>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="aj-recap">
        <StatePanel
          icon="⚠"
          tone="error"
          role="alert"
          title={`Couldn’t load your ${year} recap`}
          action={
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="button" className="aj-btn" onClick={() => loadRecap()}>
                Try again
              </button>
              <button type="button" className="aj-btn aj-btn-outline" onClick={handleClose}>
                Back to Journey
              </button>
            </div>
          }
        >
          {state.error}
        </StatePanel>
      </div>
    );
  }

  return (
    <AnnualRecapBook
      data={state.data}
      reducedMotion={reducedMotion}
      initialSpread={returnSpread}
      initialElapsedMs={returnElapsedMs}
      autoPlay={recapAutoPlay}
      hasStorybook={hasStorybook}
      storyCompleted={storyCompleted}
      onOpenBook={() => setRecapAutoPlay(true)}
      onSpreadChange={(recapSpread, recapElapsedMs) => {
        saveMemoirProgress(userId, numericYear, { mode: 'recap', recapSpread, recapElapsedMs });
      }}
      onProgressChange={(recapSpread, recapElapsedMs) => {
        saveMemoirProgress(userId, numericYear, { mode: 'recap', recapSpread, recapElapsedMs });
      }}
      onClose={handleClose}
      onFinishRecap={() => startStorybookLoad(hasStorybook ? (storyCompleted ? 'review' : 'continue') : 'name')}
    />
  );
}
