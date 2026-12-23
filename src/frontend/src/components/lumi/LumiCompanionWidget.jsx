import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LumiBlanketSleepSvg } from './LumiBlanketSleepSvg.jsx';
import { LumiEffortFlipSvg } from './LumiEffortFlipSvg.jsx';
import { LumiMascot } from './LumiMascot.jsx';
import { useLumi } from './lumiContext.js';
import {
  DEFAULT_QUOTES,
  LUMI_REACTIONS,
  randomIdleSleepDelayMs,
  resolveLumiPose,
  resolvePageWhisper,
} from './lumiPoses.js';

const DESKTOP_MEDIA_QUERY = '(min-width: 1180px)';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const DESKTOP_SIZE = 136;
const MOBILE_SIZE = 92;
const FLIP_DURATION_MS = 850;
const DROWSY_DURATION_MS = 1800;
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'focusin'];

function isReducedMotionActive() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches
      || (typeof document !== 'undefined'
        && document.documentElement?.getAttribute('data-motion') === 'reduced'),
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

export function computeCompanionPosition({ flippingSide, size, layout }) {
  const { viewportW, viewportH, book } = layout;
  const pad = viewportW < 1180 ? 8 : 12;

  if (flippingSide === 'right') {
    const x = Math.max(
      pad,
      Math.min(viewportW - size - pad, Math.round(book.right - size * 0.34)),
    );
    const y = Math.max(
      pad,
      Math.min(viewportH - size - pad, Math.round(book.top + book.height * 0.62 - size * 0.5)),
    );
    return { x, y, alignRight: true, placeCardBelow: y < 220 };
  }

  if (flippingSide === 'left') {
    const x = Math.max(
      pad,
      Math.min(viewportW - size - pad, Math.round(book.left - size * 0.66)),
    );
    const y = Math.max(
      pad,
      Math.min(viewportH - size - pad, Math.round(book.top + book.height * 0.62 - size * 0.5)),
    );
    return { x, y, alignRight: false, placeCardBelow: y < 220 };
  }

  // Calm grounded bottom-left perch beside the open book (always fully visible)
  const x = Math.max(
    pad,
    Math.min(viewportW - size - pad, Math.round(book.left - size * 0.85)),
  );
  const y = Math.max(
    pad,
    Math.min(viewportH - size - pad, Math.round(book.bottom - size + 8)),
  );
  return { x, y, alignRight: false, placeCardBelow: y < 220 };
}

/**
 * Grounded Lumi companion perched calmly beside the bottom-left edge of the open book.
 * Performs a grimacing page-edge heave on page flips, falls asleep under a cozy
 * quilted blanket after a random idle interval, and offers scenic prompts on /record.
 */
export function LumiCompanionWidget({
  assetBasePath = '/lumi',
  currentPath = '/',
  enablePageFlip = false,
  isRecording: isRecordingProp,
  isWriting: isWritingProp,
  isReflecting: isReflectingProp,
  streakDays: streakDaysProp,
  hasEntryToday: hasEntryTodayProp,
  hasRecapData: hasRecapDataProp,
  moodLevel: moodLevelProp,
  turnKey,
  turnDirection = 'none',
  isRecordPage = false,
  suggestedTheme = null,
  onAcceptScenicTheme,
  onCycleScenicTheme,
  quotes = DEFAULT_QUOTES,
  onStartTutorial,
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
  const moodLevel = moodLevelProp ?? null;

  const [cardOpen, setCardOpen] = useState(false);
  const [mode, setMode] = useState('quote');
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [scenicDismissed, setScenicDismissed] = useState(false);
  const [flipState, setFlipState] = useState({ side: null, seq: 0 });
  const [sleepPhase, setSleepPhase] = useState('awake');
  const [hovered, setHovered] = useState(false);
  const [interactionCount, setInteractionCount] = useState(0);
  const [reaction, setReaction] = useState(null);
  const [mascotSize, setMascotSize] = useState(readMascotSize);
  const [layout, setLayout] = useState(measureLayout);
  const [reducedMotion, setReducedMotion] = useState(isReducedMotionActive);

  const rootRef = useRef(null);
  const prevTurnKeyRef = useRef(turnKey);
  const flipTimerRef = useRef(null);
  const idleTimerRef = useRef(null);
  const drowsyTimerRef = useRef(null);
  const reactionTimerRef = useRef(null);
  const interactionCountRef = useRef(0);

  const flippingSide = enablePageFlip ? flipState.side : null;

  const clearSleepTimers = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (drowsyTimerRef.current) {
      window.clearTimeout(drowsyTimerRef.current);
      drowsyTimerRef.current = null;
    }
  }, []);

  // Track responsive mascot size, .book geometry, and reduced-motion preference
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncMetrics = () => {
      setMascotSize(readMascotSize());
      setLayout(measureLayout());
      setReducedMotion(isReducedMotionActive());
    };
    syncMetrics();

    const sizeMq = window.matchMedia?.(DESKTOP_MEDIA_QUERY);
    const motionMq = window.matchMedia?.(REDUCED_MOTION_QUERY);
    window.addEventListener('resize', syncMetrics);

    const bindMq = (mq) => {
      if (mq?.addEventListener) mq.addEventListener('change', syncMetrics);
      else if (mq?.addListener) mq.addListener(syncMetrics);
    };
    const unbindMq = (mq) => {
      if (mq?.removeEventListener) mq.removeEventListener('change', syncMetrics);
      else if (mq?.removeListener) mq.removeListener(syncMetrics);
    };
    bindMq(sizeMq);
    bindMq(motionMq);

    let observer = null;
    if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.documentElement) {
      observer = new MutationObserver(syncMetrics);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-motion'],
      });
    }

    return () => {
      window.removeEventListener('resize', syncMetrics);
      unbindMq(sizeMq);
      unbindMq(motionMq);
      observer?.disconnect();
    };
  }, []);

  // Reset scenic suggestion dismissal when leaving the audio record page
  useEffect(() => {
    if (!isRecordPage) setScenicDismissed(false);
  }, [isRecordPage]);

  // Clear active flip cleanly if reduced motion is enabled mid-animation
  useEffect(() => {
    if (!reducedMotion) return undefined;
    if (flipTimerRef.current && typeof window !== 'undefined') {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    setFlipState((prev) => (prev.side ? { ...prev, side: null } : prev));
    return undefined;
  }, [reducedMotion]);

  // Page-flip effort animation (disabled by default via enablePageFlip = false)
  useEffect(() => {
    if (prevTurnKeyRef.current === turnKey) return undefined;
    prevTurnKeyRef.current = turnKey;

    if (!enablePageFlip) return undefined;
    if (typeof window === 'undefined') return undefined;
    if (reducedMotion || isReducedMotionActive()) return undefined;
    if (turnDirection !== 'forward' && turnDirection !== 'back') return undefined;

    const side = turnDirection === 'forward' ? 'right' : 'left';
    clearSleepTimers();
    setSleepPhase('awake');
    setCardOpen(false);
    setLayout(measureLayout());
    setFlipState((prev) => ({ side, seq: prev.seq + 1 }));

    if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
    flipTimerRef.current = window.setTimeout(() => {
      setFlipState((prev) => ({ ...prev, side: null }));
      flipTimerRef.current = null;
    }, FLIP_DURATION_MS);

    return undefined;
  }, [enablePageFlip, turnKey, turnDirection, reducedMotion, clearSleepTimers]);

  // Clear timers on unmount
  useEffect(() => () => {
    if (flipTimerRef.current && typeof window !== 'undefined') {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    if (reactionTimerRef.current && typeof window !== 'undefined') {
      window.clearTimeout(reactionTimerRef.current);
      reactionTimerRef.current = null;
    }
    clearSleepTimers();
  }, [clearSleepTimers]);

  // Random idle -> drowsy (1.8s) -> sleeping under blanket, waking on real user activity
  const sleepPaused = isRecording || isWriting || cardOpen || Boolean(flippingSide) || reducedMotion;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (sleepPaused) {
      clearSleepTimers();
      setSleepPhase('awake');
      return undefined;
    }

    const scheduleIdleSleep = () => {
      clearSleepTimers();
      const delay = randomIdleSleepDelayMs();
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = null;
        setSleepPhase('drowsy');
        drowsyTimerRef.current = window.setTimeout(() => {
          drowsyTimerRef.current = null;
          setSleepPhase('sleeping');
        }, DROWSY_DURATION_MS);
      }, delay);
    };

    const handleActivity = (event) => {
      if (
        event?.type !== 'wheel'
        && rootRef.current
        && event?.target
        && rootRef.current.contains(event.target)
      ) {
        return;
      }
      setSleepPhase((prev) => (prev === 'awake' ? prev : 'awake'));
      scheduleIdleSleep();
    };

    scheduleIdleSleep();
    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }

    return () => {
      clearSleepTimers();
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleActivity);
      }
    };
  }, [sleepPaused, clearSleepTimers]);

  // Close click card on Escape or outside pointerdown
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

  const basePose = resolveLumiPose({
    isRecording,
    isWriting,
    isReflecting,
    mode,
    cardOpen,
    hasEntryToday,
    streakDays,
    moodLevel,
  });
  const activePose = sleepPhase === 'drowsy' ? 'sleepy' : basePose;

  const safeQuotes = quotes.length > 0 ? quotes : DEFAULT_QUOTES;
  const activeQuote = safeQuotes[quoteIdx % safeQuotes.length];

  const triggerReaction = useCallback((kind, note) => {
    const nextCount = interactionCountRef.current + 1;
    interactionCountRef.current = nextCount;
    const preset = LUMI_REACTIONS[(nextCount - 1) % LUMI_REACTIONS.length];
    setInteractionCount(nextCount);
    setReaction({
      kind: kind || preset.kind,
      note: note || preset.note,
      seq: nextCount,
    });
    if (typeof window !== 'undefined') {
      if (reactionTimerRef.current) window.clearTimeout(reactionTimerRef.current);
      reactionTimerRef.current = window.setTimeout(() => {
        setReaction((prev) => (prev ? { ...prev, fading: true } : null));
        reactionTimerRef.current = window.setTimeout(() => {
          setReaction(null);
          reactionTimerRef.current = null;
        }, 280);
      }, 950);
    }
  }, []);

  const handleMascotClick = () => {
    const wasSleeping = sleepPhase !== 'awake';
    if (wasSleeping) {
      clearSleepTimers();
      setSleepPhase('awake');
      triggerReaction('wake', 'Lumi stretches awake! ✦');
    } else {
      const nextPreset = LUMI_REACTIONS[interactionCount % LUMI_REACTIONS.length];
      triggerReaction(nextPreset.kind, nextPreset.note);
    }
    setLayout(measureLayout());
    setCardOpen((prev) => !prev);
  };

  const showScenicSuggestion = Boolean(
    isRecordPage === true
      && !isRecording
      && !cardOpen
      && suggestedTheme?.prompt
      && !scenicDismissed
      && !flippingSide,
  );

  const showWhisper = Boolean(
    hovered
      && !cardOpen
      && !showScenicSuggestion
      && !flippingSide,
  );

  const whisperText = resolvePageWhisper({
    currentPath,
    sleepPhase,
    isRecording,
    isWriting,
    isReflecting,
    hasEntryToday,
    streakDays,
    moodLevel,
  });

  const placement = computeCompanionPosition({
    flippingSide,
    size: mascotSize,
    layout,
  });

  const stateClass = flippingSide
    ? `lumi-state--flipping lumi-state--flipping-${flippingSide}`
    : 'lumi-state--perched';
  const sleepClass = !flippingSide && sleepPhase !== 'awake'
    ? `lumi-sleep--${sleepPhase}`
    : '';
  const alignClass = placement.alignRight ? 'is-align-right' : '';
  const belowClass = placement.placeCardBelow ? 'is-card-below' : '';
  const hoverClass = hovered ? 'is-hovered' : '';

  return (
    <aside
      ref={rootRef}
      className={`lumi-companion ${stateClass} ${sleepClass} ${alignClass} ${belowClass} ${hoverClass}`.trim()}
      data-lumi-state={flippingSide ? `flipping-${flippingSide}` : 'perched'}
      data-sleep-phase={sleepPhase}
      data-lumi-reaction={reaction?.kind ?? 'idle'}
      data-lumi-interactions={interactionCount}
      style={{ transform: `translate3d(${placement.x}px, ${placement.y}px, 0)` }}
      aria-label="Lumi journaling companion"
    >
      {showWhisper && (
        <div
          className="lumi-hover-whisper"
          data-lumi-whisper="true"
          aria-hidden="true"
        >
          <span>{whisperText}</span>
        </div>
      )}

      {reaction && (
        <div
          key={`burst-${reaction.seq}`}
          className={`lumi-reaction-burst lumi-reaction-burst--${reaction.kind}${reaction.fading ? ' is-fading' : ''}`}
          data-lumi-burst={reaction.kind}
          aria-hidden="true"
        >
          <span className="lumi-burst-item lumi-burst-item--1">
            {reaction.kind === 'sparkle' || reaction.kind === 'wake' ? '✦' : '♥'}
          </span>
          <span className="lumi-burst-item lumi-burst-item--2">✦</span>
          <span className="lumi-burst-item lumi-burst-item--3">♪</span>
          <svg className="lumi-burst-item lumi-burst-item--4 lumi-burst-leaf" viewBox="0 0 20 20" width="14" height="14">
            <path d="M16 4 C9 4 4 9 4 16 C11 16 16 11 16 4 Z" fill="#70977b" stroke="#3c5e47" strokeWidth="1.4" />
          </svg>
        </div>
      )}

      {showScenicSuggestion && (
        <div
          className="lumi-scenic-bubble"
          role="region"
          aria-label="Scenic theme suggestion"
          data-lumi-scenic="true"
        >
          <div className="lumi-scenic-header">
            <p className="lumi-scenic-prompt">{suggestedTheme.prompt}</p>
            <button
              type="button"
              className="lumi-icon-close lumi-scenic-close"
              onClick={() => setScenicDismissed(true)}
              aria-label="Dismiss scenic suggestion"
            >
              ×
            </button>
          </div>
          <div className="lumi-scenic-actions">
            <button
              type="button"
              className="lumi-btn-primary lumi-scenic-accept"
              onClick={() => {
                onAcceptScenicTheme?.(suggestedTheme.id);
                setScenicDismissed(true);
              }}
            >
              Let&apos;s go
            </button>
            <button
              type="button"
              className="lumi-btn-ghost lumi-scenic-cycle"
              onClick={() => onCycleScenicTheme?.()}
            >
              Another scene
            </button>
          </div>
          <span className="lumi-bubble-tail" aria-hidden="true" />
        </div>
      )}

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

          <div className="lumi-interact-bar">
            {LUMI_REACTIONS.slice(0, 3).map((item) => (
              <button
                key={item.kind}
                type="button"
                className="lumi-interact-btn"
                data-lumi-interact={item.kind}
                onClick={() => triggerReaction(item.kind, item.note)}
              >
                <span aria-hidden="true">{item.symbol}</span> {item.label}
              </button>
            ))}
          </div>
          {reaction?.note && (
            <p className="lumi-reaction-note" aria-live="polite">{reaction.note}</p>
          )}

          <div className="lumi-card-recap-row">
            {onStartTutorial && <button type="button" className="lumi-recap-link lumi-start-tour"
              onClick={() => { setCardOpen(false); onStartTutorial(); }}>
              <span aria-hidden="true">✦ </span>Tutorial
            </button>}
            {hasRecapData && (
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
            )}
          </div>

          <span className="lumi-card-tail" aria-hidden="true" />
        </div>
      )}

      <div className="lumi-avatar-row">
        <div className="lumi-avatar-motion">
          {flippingSide ? (
            <span
              key={`flip-${flipState.seq}`}
              className="lumi-mascot-stage lumi-flip-motion"
              style={{ width: mascotSize, height: mascotSize }}
            >
              <span className="lumi-ground-shadow lumi-ground-shadow--effort" aria-hidden="true" />
              <LumiEffortFlipSvg side={flippingSide} size={mascotSize} />
            </span>
          ) : sleepPhase === 'sleeping' ? (
            <span className="lumi-mascot-stage" style={{ width: mascotSize, height: mascotSize }}>
              <span className="lumi-ground-shadow lumi-ground-shadow--sleep" aria-hidden="true" />
              <button
                type="button"
                onClick={handleMascotClick}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                onFocus={() => setHovered(true)}
                onBlur={() => setHovered(false)}
                aria-label="Wake Lumi and open Lumi note"
                className="lumi-mascot-btn lumi-mascot-btn--sleeping"
                style={{ width: mascotSize, height: mascotSize, cursor: 'pointer' }}
              >
                <LumiBlanketSleepSvg size={mascotSize} />
              </button>
            </span>
          ) : (
            <LumiMascot
              pose={activePose}
              size={mascotSize}
              assetBasePath={assetBasePath}
              paused={reducedMotion}
              perked={hovered}
              reacting={Boolean(reaction)}
              ambient={sleepPhase === 'awake' && !flippingSide}
              onClick={handleMascotClick}
              onHoverChange={setHovered}
              ariaLabel={cardOpen ? 'Close Lumi note' : 'Open Lumi note'}
            />
          )}
        </div>

        {isRecording && <span className="lumi-status-pill">Listening…</span>}
      </div>
    </aside>
  );
}

export default LumiCompanionWidget;
