import React, { useEffect, useRef, useState } from 'react';
import { LumiMascot } from './LumiMascot';
import { useLumi } from './lumiContext';
import { DEFAULT_QUOTES, nextLumiStage, resolveLumiPose } from './lumiPoses';

const RECAP_DISMISS_KEY = 'aurajournal_lumi_recap_dismissed';
const FIRST_MOVE_DELAY_MS = 2500;
const STAGE_INTERVAL_MS = 8000;
const WALK_STEP_INTERVAL_MS = 1800;
const HOP_DURATION_MS = 560;
const DESKTOP_MEDIA_QUERY = '(min-width: 1180px)';
const DESKTOP_SIZE = 152;
const MOBILE_SIZE = 104;
const WALK_RATIOS = [0, 0.5, 1, 0.5];

function isReducedMotionActive() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      || document.documentElement?.getAttribute('data-motion') === 'reduced',
  );
}

function readMascotSize() {
  if (typeof window === 'undefined') return DESKTOP_SIZE;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches ? DESKTOP_SIZE : MOBILE_SIZE;
  }
  return window.innerWidth >= 1180 ? DESKTOP_SIZE : MOBILE_SIZE;
}

function measureLayout() {
  if (typeof window === 'undefined') {
    return {
      viewportW: 1280,
      viewportH: 800,
      book: { left: 180, top: 90, right: 1100, bottom: 710, width: 920, height: 620 },
    };
  }
  const viewportW = window.innerWidth || 1280;
  const viewportH = window.innerHeight || 800;
  const rect = typeof document !== 'undefined'
    ? document.querySelector('.book')?.getBoundingClientRect()
    : null;
  if (rect && rect.width > 0 && rect.height > 0) {
    return {
      viewportW,
      viewportH,
      book: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      },
    };
  }
  const fallbackW = Math.min(920, Math.round(viewportW * 0.84));
  const fallbackH = Math.min(620, Math.round(viewportH * 0.78));
  const left = Math.round((viewportW - fallbackW) / 2);
  const top = Math.round((viewportH - fallbackH) / 2);
  return {
    viewportW,
    viewportH,
    book: {
      left,
      top,
      right: left + fallbackW,
      bottom: top + fallbackH,
      width: fallbackW,
      height: fallbackH,
    },
  };
}

function computeStagePosition({ stage, size, layout, walkStep, cardOpen }) {
  const { viewportW, viewportH, book } = layout;
  let x = -Math.round(size * 0.46);
  let y = viewportH - size - 28;

  if (stage === 'walk-bottom-rim') {
    const leftX = Math.max(12, Math.round(book.left + book.width * 0.10));
    const rightX = Math.max(
      leftX + 48,
      Math.min(viewportW - size - 12, Math.round(book.right - book.width * 0.10 - size)),
    );
    const ratio = WALK_RATIOS[walkStep % WALK_RATIOS.length];
    x = Math.round(leftX + (rightX - leftX) * ratio);
    y = Math.max(4, Math.min(viewportH - size - 4, Math.round(book.bottom - size + 16)));
  } else if (stage === 'peek-top-rim') {
    x = Math.round(book.left + book.width * 0.24);
    y = -Math.round(size * 0.44);
  } else if (stage === 'peek-right-recap') {
    x = viewportW - Math.round(size * 0.54);
    y = Math.max(96, Math.min(viewportH - size - 16, Math.round(book.top + 190)));
  }

  if (!cardOpen) {
    return { x, y, alignRight: false, placeCardBelow: false };
  }

  const alignRight = x > viewportW / 2;
  const placeCardBelow = y < 240;
  const cardWidth = viewportW < 1180 ? Math.min(260, viewportW - 32) : 272;

  const clampedX = alignRight
    ? Math.max(cardWidth - size + 16, Math.min(x, viewportW - size - 16))
    : Math.max(16, Math.min(x, viewportW - cardWidth - 16));

  const clampedY = placeCardBelow
    ? Math.max(16, Math.min(y, Math.max(16, viewportH - size - 240)))
    : Math.max(
        Math.min(240, Math.max(16, viewportH - size - 20)),
        Math.min(y, viewportH - size - 20),
      );

  return { x: clampedX, y: clampedY, alignRight, placeCardBelow };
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
  turnKey,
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
  const [hasMovedOnce, setHasMovedOnce] = useState(false);
  const [walkState, setWalkState] = useState({ step: 0, facingLeft: false });
  const [isHopping, setIsHopping] = useState(false);
  const [mascotSize, setMascotSize] = useState(readMascotSize);
  const [layout, setLayout] = useState(measureLayout);
  const [recapDismissed, setRecapDismissed] = useState(readRecapDismissed);

  const rootRef = useRef(null);
  const prevTurnKeyRef = useRef(turnKey);
  const hopTimerRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncMetrics = () => {
      setMascotSize(readMascotSize());
      setLayout(measureLayout());
    };
    syncMetrics();

    const mq = window.matchMedia?.(DESKTOP_MEDIA_QUERY);
    window.addEventListener('resize', syncMetrics);
    if (mq?.addEventListener) {
      mq.addEventListener('change', syncMetrics);
    } else if (mq?.addListener) {
      mq.addListener(syncMetrics);
    }

    return () => {
      window.removeEventListener('resize', syncMetrics);
      if (mq?.removeEventListener) {
        mq.removeEventListener('change', syncMetrics);
      } else if (mq?.removeListener) {
        mq.removeListener(syncMetrics);
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    setLayout(measureLayout());
    return undefined;
  }, [stage]);

  useEffect(() => {
    if (isReducedMotionActive()) {
      setStage('peek-left');
      return undefined;
    }
    if (isBusy) {
      setStage('walk-bottom-rim');
      return undefined;
    }
    if (cardOpen) return undefined;

    if (!hasMovedOnce) {
      const firstTimer = window.setTimeout(() => {
        setHasMovedOnce(true);
        setStage((prev) => nextLumiStage(prev, { hasRecapData, recapDismissed, isBusy: false }));
      }, FIRST_MOVE_DELAY_MS);
      return () => window.clearTimeout(firstTimer);
    }

    const timer = window.setInterval(() => {
      setStage((prev) => nextLumiStage(prev, { hasRecapData, recapDismissed, isBusy: false }));
    }, STAGE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isBusy, cardOpen, hasRecapData, recapDismissed, hasMovedOnce]);

  useEffect(() => {
    if (stage !== 'walk-bottom-rim' || cardOpen || isReducedMotionActive()) {
      setWalkState({ step: 0, facingLeft: false });
      return undefined;
    }
    const walkTimer = window.setInterval(() => {
      setWalkState(({ step }) => {
        const next = (step + 1) % WALK_RATIOS.length;
        return { step: next, facingLeft: next === 3 || next === 0 };
      });
    }, WALK_STEP_INTERVAL_MS);
    return () => window.clearInterval(walkTimer);
  }, [stage, cardOpen]);

  useEffect(() => {
    if (prevTurnKeyRef.current === turnKey) return undefined;
    prevTurnKeyRef.current = turnKey;
    if (isReducedMotionActive()) return undefined;

    setIsHopping(true);
    if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
    hopTimerRef.current = window.setTimeout(() => {
      setIsHopping(false);
      hopTimerRef.current = null;
    }, HOP_DURATION_MS);
    return undefined;
  }, [turnKey]);

  useEffect(() => () => {
    if (hopTimerRef.current && typeof window !== 'undefined') {
      window.clearTimeout(hopTimerRef.current);
    }
  }, []);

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

  const effectiveMode = stage === 'peek-right-recap' && !cardOpen && !isBusy ? 'recap' : mode;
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

  const placement = computeStagePosition({
    stage,
    size: mascotSize,
    layout,
    walkStep: walkState.step,
    cardOpen,
  });

  const stageClass = cardOpen ? 'lumi-stage--popped' : `lumi-stage--${stage}`;
  const alignClass = placement.alignRight ? 'is-align-right' : '';
  const belowClass = placement.placeCardBelow ? 'is-card-below' : '';
  const facingClass = stage === 'walk-bottom-rim' && !cardOpen && walkState.facingLeft
    ? 'is-facing-left'
    : '';

  return (
    <aside
      ref={rootRef}
      className={`lumi-companion ${stageClass} ${alignClass} ${belowClass}`.trim()}
      style={{ transform: `translate3d(${placement.x}px, ${placement.y}px, 0)` }}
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
          <div className={`lumi-hop-wrap ${isHopping ? 'is-hopping' : ''}`}>
            <div className={`lumi-facing-flip ${facingClass}`}>
              <LumiMascot
                pose={activePose}
                size={mascotSize}
                assetBasePath={assetBasePath}
                onClick={handleMascotClick}
                ariaLabel={cardOpen ? 'Close Lumi note' : 'Open Lumi note'}
              />
            </div>
          </div>
        </div>

        {stage === 'peek-right-recap' && !cardOpen && !recapDismissed && hasRecapData && (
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
