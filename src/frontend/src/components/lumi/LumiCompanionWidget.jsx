import React, { useEffect, useRef, useState } from 'react';
import { LumiMascot } from './LumiMascot';
import { useLumi } from './lumiContext';
import { DEFAULT_QUOTES, nextLumiStage, resolveLumiPose } from './lumiPoses';

const RECAP_DISMISS_KEY = 'aurajournal_lumi_recap_dismissed';
const STAGE_INTERVAL_MS = 16000;

function isReducedMotionActive() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      || document.documentElement?.getAttribute('data-motion') === 'reduced',
  );
}

function readRecapDismissed() {
  if (typeof sessionStorage === 'undefined') return false;
  try {
    return sessionStorage.getItem(RECAP_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Lifeful 3D spatial Lumi companion anchored to the physical book/screen edges.
 * Never overlaps journal text and keeps pages clean when closed.
 */
export function LumiCompanionWidget({
  assetBasePath = '/lumi',
  isRecording: isRecordingProp,
  isWriting: isWritingProp,
  isReflecting: isReflectingProp,
  streakDays: streakDaysProp,
  hasEntryToday: hasEntryTodayProp,
  hasRecapData: hasRecapDataProp,
  quotes = DEFAULT_QUOTES,
  onStartEntry,
  onOpenRecap,
}) {
  const ctx = useLumi();
  const signal = ctx?.signal ?? {};

  const isRecording = isRecordingProp ?? Boolean(signal.isRecording);
  const isWriting = isWritingProp ?? Boolean(signal.isWriting);
  const isReflecting = isReflectingProp ?? Boolean(signal.isReflecting);
  const streakDays = streakDaysProp ?? signal.streakDays ?? 0;
  const hasEntryToday = hasEntryTodayProp ?? Boolean(signal.hasEntryToday);
  const hasRecapData = hasRecapDataProp ?? Boolean(signal.hasRecapData);

  const isBusy = isRecording || isWriting || isReflecting;

  const [cardOpen, setCardOpen] = useState(false);
  const [mode, setMode] = useState('quote');
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [stage, setStage] = useState('peek-left');
  const [recapDismissed, setRecapDismissed] = useState(readRecapDismissed);

  const rootRef = useRef(null);

  useEffect(() => {
    if (isBusy) {
      setStage('rim-walk');
      return undefined;
    }
    if (cardOpen || isReducedMotionActive()) return undefined;
    const timer = window.setInterval(() => {
      setStage((prev) => nextLumiStage(prev, { hasRecapData, recapDismissed, isBusy: false }));
    }, STAGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isBusy, cardOpen, hasRecapData, recapDismissed]);

  useEffect(() => {
    if (!cardOpen || typeof document === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setCardOpen(false);
    };
    const handlePointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setCardOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [cardOpen]);

  const effectiveMode = stage === 'peek-recap' && !cardOpen && !isBusy ? 'recap' : mode;
  const activePose = resolveLumiPose({
    isRecording,
    isWriting,
    isReflecting,
    mode: effectiveMode,
    cardOpen,
    hasEntryToday,
    streakDays,
  });

  const safeQuotes = quotes.length > 0 ? quotes : DEFAULT_QUOTES;
  const activeQuote = safeQuotes[quoteIdx % safeQuotes.length];

  const handleMascotClick = () => {
    setCardOpen((prev) => !prev);
  };

  const handleDismissRecap = (event) => {
    event.stopPropagation();
    setRecapDismissed(true);
    if (typeof sessionStorage !== 'undefined') {
      try {
        sessionStorage.setItem(RECAP_DISMISS_KEY, '1');
      } catch {
        // Ignore storage restrictions
      }
    }
    setStage('peek-left');
  };

  const stageClass = cardOpen ? 'lumi-stage--popped' : `lumi-stage--${stage}`;

  return (
    <aside
      ref={rootRef}
      className={`lumi-companion ${stageClass}`}
      aria-label="Lumi journaling companion"
    >
      {cardOpen && (
        <div className="lumi-paper-card" role="dialog" aria-label="Lumi note">
          <div className="lumi-card-header">
            <div className="lumi-mode-tabs" role="tablist" aria-label="Lumi modes">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'quote'}
                className={`lumi-mode-tab ${mode === 'quote' ? 'is-active' : ''}`}
                onClick={() => setMode('quote')}
              >
                Quote
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'reminder'}
                className={`lumi-mode-tab ${mode === 'reminder' ? 'is-active' : ''}`}
                onClick={() => setMode('reminder')}
              >
                Reminder
              </button>
            </div>
            <button
              type="button"
              className="lumi-icon-close"
              onClick={() => setCardOpen(false)}
              aria-label="Close Lumi note"
            >
              ×
            </button>
          </div>

          {mode === 'quote' ? (
            <>
              <blockquote className="lumi-quote-text">“{activeQuote.text}”</blockquote>
              <div className="lumi-card-footer">
                <span className="lumi-quote-author">— {activeQuote.author}</span>
                <button
                  type="button"
                  className="lumi-btn-ghost"
                  onClick={() => setQuoteIdx((i) => (i + 1) % safeQuotes.length)}
                >
                  Another
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="lumi-card-body">
                {streakDays > 0 && !hasEntryToday
                  ? `Your ${streakDays}-day lantern is waiting for a tiny note before midnight.`
                  : 'Want to capture a quiet thought on today’s page?'}
              </p>
              <div className="lumi-card-actions">
                <button
                  type="button"
                  className="lumi-btn-ghost"
                  onClick={() => setCardOpen(false)}
                >
                  Later
                </button>
                <button
                  type="button"
                  className="lumi-btn-primary"
                  onClick={() => {
                    setCardOpen(false);
                    onStartEntry?.();
                  }}
                >
                  Open Today&apos;s Page
                </button>
              </div>
            </>
          )}

          {hasRecapData && (
            <div className="lumi-card-recap-row">
              <button
                type="button"
                className="lumi-recap-link"
                onClick={() => {
                  setCardOpen(false);
                  onOpenRecap?.();
                }}
              >
                Open 2026 Recap ✨
              </button>
            </div>
          )}

          <span className="lumi-card-tail" aria-hidden="true" />
        </div>
      )}

      <div className="lumi-avatar-row">
        <div className="lumi-3d-body">
          <LumiMascot
            pose={activePose}
            size={84}
            assetBasePath={assetBasePath}
            onClick={handleMascotClick}
            ariaLabel={cardOpen ? 'Close Lumi note' : 'Open Lumi note'}
          />
        </div>

        {stage === 'peek-recap' && !cardOpen && !recapDismissed && hasRecapData && (
          <div className="lumi-whisper-pill">
            <button
              type="button"
              className="lumi-whisper-action"
              onClick={() => onOpenRecap?.()}
            >
              2026 Recap ✨
            </button>
            <button
              type="button"
              className="lumi-whisper-close"
              onClick={handleDismissRecap}
              aria-label="Dismiss recap whisper"
            >
              ×
            </button>
          </div>
        )}

        {isRecording && <span className="lumi-status-pill">Listening…</span>}
      </div>
    </aside>
  );
}

export default LumiCompanionWidget;
