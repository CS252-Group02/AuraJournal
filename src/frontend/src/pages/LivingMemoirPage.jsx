import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import LivingMemoirApp from '../features/memoir/LivingMemoirApp.tsx';
import { loadMemoir, persistMemoirTitle } from '../features/memoir/memoirApi.ts';
import { usePreferences } from '../features/settings/usePreferences.js';

export default function LivingMemoirPage() {
  const { year: yearParam } = useParams();
  const navigate = useNavigate();
  const [preferences] = usePreferences();
  const year = Number(yearParam);
  const reducedMotion = preferences?.motion === 'reduced';
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  const load = useCallback((signal) => {
    setState({ status: 'loading', data: null, error: null });
    return loadMemoir(year, signal)
      .then((data) => {
        if (!signal?.aborted) setState({ status: 'ready', data, error: null });
      })
      .catch((error) => {
        if (signal?.aborted || error?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: error?.message || 'Could not load your living memoir.' });
      });
  }, [year]);

  useEffect(() => {
    if (!Number.isInteger(year) || year < 1970 || year > 2100) return;
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (!Number.isInteger(year) || year < 1970 || year > 2100) {
    return (
      <div className="lm-app-shell">
        <StatePanel icon="⚠" tone="error" role="alert" title="Invalid memoir year">
          Choose a year from 1970 to 2100.
        </StatePanel>
      </div>
    );
  }

  if (state.status === 'loading') {
    return (
      <div className="lm-app-shell">
        <StatePanel icon="✦" title={`Gathering your ${year} story…`}>
          Loading your pages and chapter map.
        </StatePanel>
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <div className="lm-app-shell">
        <StatePanel
          icon="⚠"
          tone="error"
          role="alert"
          title={`Couldn’t load your ${year} memoir`}
          action={<button type="button" className="aj-btn" onClick={() => load()}>Try again</button>}
        >
          {state.error}
        </StatePanel>
      </div>
    );
  }

  return (
    <LivingMemoirApp
      recapData={state.data.recap}
      chapters={state.data.chapters}
      initialTitle={state.data.savedTitle}
      initialStage="creation"
      reducedMotion={reducedMotion}
      onPersistTitle={(title) => persistMemoirTitle(year, title)}
      onBackToRecap={() => navigate(`/recap/${year}`)}
    />
  );
}
