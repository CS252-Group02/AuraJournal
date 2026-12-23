import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import { LivingMemoirApp } from '../features/memoir/LivingMemoirApp.tsx';
import { generateMemoirChapterTitles, loadMemoir, persistMemoirTitle } from '../features/memoir/memoirApi.ts';
import AnnualRecapBook from '../features/recap/AnnualRecapBook.jsx';
import { usePreferences } from '../features/settings/usePreferences.js';
import { api } from '../lib/api.js';

import { useAuth } from '../auth/Auth.jsx';
import { ReplayBooks } from '../features/memoir/ReplayBooks.tsx';
import { loadMemoirProgress, resetMemoirProgress, saveMemoirProgress } from '../features/memoir/memoirProgress.ts';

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

  const [choosing, setChoosing] = useState(() => {
    const saved = loadMemoirProgress(userId, numericYear);
    return Boolean(location.state?.fromJourney && saved &&
      (saved.storyCompleted || saved.bookBound || saved.recapSpread > 0 || saved.mode === 'storybook'));
  });
  // Consume the home-page intent once. Reloading a reading session still resumes it.
  useEffect(() => {
    if (location.state?.fromJourney) navigate(location.pathname, { replace: true });
  }, [location.pathname, location.state, navigate]);
  const [mode, setMode] = useState('recap');
  const [returnSpread, setReturnSpread] = useState(0);
  const [state, setState] = useState({ status: 'loading', data: null, error: null });
  const [memoirState, setMemoirState] = useState({ status: 'idle', data: null, error: null });
  const memoirAbortRef = useRef(null);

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
    setMode('recap');
    setReturnSpread(loadMemoirProgress(userId, numericYear)?.recapSpread ?? 0);
    setMemoirState({ status: 'idle', data: null, error: null });
    const controller = new AbortController();
    loadRecap(controller.signal);
    return () => {
      controller.abort();
      memoirAbortRef.current?.abort();
    };
  }, [loadRecap, userId, numericYear]);

  const handleClose = useCallback(() => {
    navigate(location.state?.from || '/');
  }, [navigate, location.state]);

  const startStorybookLoad = useCallback(() => {
    memoirAbortRef.current?.abort();
    const controller = new AbortController();
    memoirAbortRef.current = controller;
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
    if (!choosing && (!memoirAbortRef.current || memoirAbortRef.current.signal.aborted) &&
        loadMemoirProgress(userId, numericYear)?.mode === 'storybook') startStorybookLoad();
  }, [userId, numericYear, startStorybookLoad, choosing]);

  function replay(choice) {
    resetMemoirProgress(userId, numericYear, choice);
    setReturnSpread(choice === 'recap' ? 1 : 4);
    setChoosing(false);
    if (choice === 'storybook') startStorybookLoad();
  }

  const handleBackToRecap = useCallback(() => {
    saveMemoirProgress(userId, numericYear, { mode: 'recap', recapSpread: 4 });
    memoirAbortRef.current?.abort();
    setReturnSpread(4);
    setMode('recap');
  }, [userId, numericYear]);

  const handlePersonaUpdated = useCallback((persona) => {
    setState((prev) =>
      prev.status === 'ready' && prev.data
        ? { ...prev, data: { ...prev.data, writerPersona: persona } }
        : prev
    );
  }, []);

  const handleGenerateChapterTitles = useCallback(
    (signal) => generateMemoirChapterTitles(numericYear, { signal }),
    [numericYear]
  );

  if (choosing) {
    return <ReplayBooks year={numericYear} onChoose={replay} onClose={handleClose} />;
  }

  if (mode === 'storybook') {
    if (memoirState.status === 'loading' || memoirState.status === 'idle') {
      return (
        <div className="lm-app-shell">
          <StatePanel
            icon="✦"
            title={`Gathering your ${year} storybook…`}
            action={
              <button type="button" className="aj-btn aj-btn-outline" onClick={handleBackToRecap}>
                Back to Recap
              </button>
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
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="aj-btn" onClick={startStorybookLoad}>
                  Try again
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
      onSpreadChange={recapSpread => saveMemoirProgress(userId, numericYear, { mode: 'recap', recapSpread })}
      onClose={handleClose}
      onStartStorybook={startStorybookLoad}
      onPersonaUpdated={handlePersonaUpdated}
    />
  );
}
