import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { StatePanel } from '../components/ui/StatePanel.jsx';
import AnnualRecapBook from '../features/recap/AnnualRecapBook.jsx';
import { usePreferences } from '../features/settings/usePreferences.js';
import { api } from '../lib/api.js';

export default function AnnualRecapPage() {
  const { year: yearParam } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [preferences] = usePreferences();

  const year = yearParam || String(new Date().getFullYear());
  const reducedMotion = preferences?.motion === 'reduced';

  const [state, setState] = useState({ status: 'loading', data: null, error: null });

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
    const controller = new AbortController();
    loadRecap(controller.signal);
    return () => controller.abort();
  }, [loadRecap]);

  const handleClose = useCallback(() => {
    navigate(location.state?.from || '/');
  }, [navigate, location.state]);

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
      onClose={handleClose}
    />
  );
}
