import { measureTrail } from "./trailTiming";
import { clampMemoirProgress, loadMemoirProgress, saveMemoirProgress } from "./memoirProgress";
import { ExportDialog } from "./ExportDialog";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { BookCreationSequence } from "./BookCreationSequence";
import { MapZoomCanvas } from "./MapZoomCanvas";
import { PeekingLumi } from "./PeekingLumi";
import { MemoirEntryArt } from "./MemoirEntryArt";
import { StoryModal } from "./StoryModal";
import { LumiRecapSvg } from "./LumiRecapSvg";
import { playPageTurn } from "../../lib/pageTurnSound.js";
import type { ChapterArc, ChapterTitlesResponse, MemoirChapter, RecapData, SideStory } from "./types";
import "./livingMemoir.css";

export type MemoirStage = "creation" | "toc" | "chapter";

export interface LivingMemoirAppProps {
  offline?: boolean;
  userId?: string | null;
  recapData: RecapData;
  chapters: MemoirChapter[];
  chapterTitlesSource?: "groq" | "fallback";
  initialTitle?: string | null;
  initialStage?: MemoirStage;
  reducedMotion?: boolean;
  onPersistTitle?: (title: string) => void | Promise<void>;
  onGenerateChapterTitles?: (signal: AbortSignal) => Promise<ChapterTitlesResponse>;
  onBackToRecap?: () => void;
  onClose?: () => void;
}

const LOCKED_CHAPTER_TOAST = "Finish the active chapter first — Lumi is still walking this trail";

function isDomReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement?.getAttribute("data-motion") === "reduced") {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

/**
 * Unified Living Memoir Storybook orchestrator:
 *   1. Creation Theatre: Naming Spread -> Lumi Writing -> "Ta-da!" -> 3D Book Open
 *   2. Read-Only Table of Contents with bespoke SceneArtSvg thumbnails & tags
 *   3. Bound Storybook Shell with Right-Edge Bookmark Rail, 3D Page-Flip Overlay,
 *      IG/FB Segmented Story Bar, Semantic Zoom MapZoomCanvas, 3-Layer PeekingLumi & StoryModal
 */
export const LivingMemoirApp: React.FC<LivingMemoirAppProps> = ({
  offline = false,
  userId,
  recapData,
  chapters: sourceChapters,
  chapterTitlesSource = "fallback",
  initialTitle,
  initialStage = "creation",
  reducedMotion = false,
  onPersistTitle,
  onGenerateChapterTitles,
  onBackToRecap,
  onClose,
}) => {
  const [chapterTitleOverrides, setChapterTitleOverrides] = useState<Record<string, string>>({});
  const measuredChapters = React.useMemo(() => sourceChapters.map(measureTrail), [sourceChapters]);
  const chapters = React.useMemo(
    () =>
      measuredChapters.map((chapter) => {
        const nextTitle = chapterTitleOverrides[chapter.id];
        return nextTitle && nextTitle !== chapter.title ? { ...chapter, title: nextTitle } : chapter;
      }),
    [measuredChapters, chapterTitleOverrides]
  );
  const effectiveInitialStage: MemoirStage =
    initialStage === "chapter" && chapters.length === 0 ? "toc" : initialStage;

  const year = recapData.year;

  useEffect(() => {
    setChapterTitleOverrides({});
  }, [userId, year, sourceChapters]);

  useEffect(() => {
    if (offline || !onGenerateChapterTitles || sourceChapters.length === 0 || chapterTitlesSource === "groq") {
      return;
    }
    const controller = new AbortController();
    void Promise.resolve(onGenerateChapterTitles(controller.signal))
      .then((result) => {
        if (controller.signal.aborted || !result || result.source !== "groq" || !result.titles) return;
        setChapterTitleOverrides((prev) => ({ ...prev, ...result.titles }));
      })
      .catch(() => {
        // Silently preserve content-aware fallback titles if AI generation is unavailable.
      });
    return () => controller.abort();
  }, [offline, onGenerateChapterTitles, sourceChapters, chapterTitlesSource, userId, year]);
  const startAt = (chapter?: MemoirChapter) =>
    chapter?.arcs.length === 1 ? 0.08 : chapter?.arcs[0]?.pathT ?? 0;
  const [initial] = useState(() => {
    const saved = loadMemoirProgress(userId, year);
    const state = clampMemoirProgress(saved, chapters.map(ch => ch.arcs.length));
    if (!saved?.bookBound && chapters.length) {
      state.stage = effectiveInitialStage;
      state.bookBound = effectiveInitialStage !== "creation";
    }
    if (!saved?.walkProgress) state.walkProgress = startAt(chapters[state.activeChapterIdx]);
    // Older snapshots used equal time per arc. Reconcile with actual path distances.
    const current = chapters[state.activeChapterIdx];
    if (current && current.arcs.length > 1 && !state.storyCompleted) {
      state.revealedCountByChapter[state.activeChapterIdx] = current.arcs.filter(
        arc => arc.pathT <= state.walkProgress
      ).length;
    }
    if (offline) {
      state.unlockedChapterIdx = Math.max(0, chapters.length - 1);
      state.revealedCountByChapter = chapters.map(ch => ch.arcs.length);
      state.storyCompleted = true;
      state.walkProgress = 1;
    }
    return state;
  });
  const [stage, setStage] = useState<MemoirStage>(initial.stage);
  const [bookTitle, setBookTitle] = useState(
    initialTitle || recapData.recommendedTitles[0] || `My ${year} Journal`
  );
  const [showCover, setShowCover] = useState(false);
  const [renamingCover, setRenamingCover] = useState(false);
  const [coverTitleDraft, setCoverTitleDraft] = useState(bookTitle);
  const [coverRenameError, setCoverRenameError] = useState("");
  const [savingCoverTitle, setSavingCoverTitle] = useState(false);
  const [bookBound, setBookBound] = useState(initial.bookBound);

  const [activeChapterIdx, setActiveChapterIdx] = useState(initial.activeChapterIdx);
  const [viewingChapterIdx, setViewingChapterIdx] = useState(initial.viewingChapterIdx);
  const [unlockedChapterIdx, setUnlockedChapterIdx] = useState(initial.unlockedChapterIdx);
  const [revealedCountByChapter, setRevealedCountByChapter] = useState(initial.revealedCountByChapter);
  const [walkProgress, setWalkProgress] = useState(initial.walkProgress);
  const [walkSpeed, setWalkSpeed] = useState(1);
  const [storyCompleted, setStoryCompleted] = useState(initial.storyCompleted);
  const [showExportPrompt, setShowExportPrompt] = useState(false);
  const [userPaused, setUserPaused] = useState(initial.storyCompleted);

  // Keep mode separate so a final cursor flush cannot override Back to Recap.
  useEffect(() => {
    saveMemoirProgress(userId, year, { mode: "storybook" });
  }, [userId, year]);

  const cursor = useRef(walkProgress);
  useEffect(() => { cursor.current = walkProgress; }, [walkProgress]);
  useEffect(() => {
    saveMemoirProgress(userId, year, { stage, bookBound, activeChapterIdx, viewingChapterIdx,
      unlockedChapterIdx, revealedCountByChapter, storyCompleted, walkProgress: cursor.current });
  }, [userId, year, stage, bookBound, activeChapterIdx, viewingChapterIdx,
      unlockedChapterIdx, revealedCountByChapter, storyCompleted]);

  useEffect(() => {
    let saved = cursor.current;
    const flush = () => {
      if (saved === cursor.current) return;
      saved = cursor.current;
      saveMemoirProgress(userId, year, { walkProgress: saved });
    };
    const timer = window.setInterval(flush, 500);
    window.addEventListener("beforeunload", flush);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", flush);
      flush();
    };
  }, [userId, year]);

  const [isZoomed, setIsZoomed] = useState(false);

  // 3D page flip overlay & locked feedback
  const [flipDir, setFlipDir] = useState<"next" | "prev" | null>(null);
  const [shakingKey, setShakingKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string>("");

  // Peeking Lumi state when user lingers on a previous page
  const [peekVisible, setPeekVisible] = useState(false);
  const [peekSnoozeUntil, setPeekSnoozeUntil] = useState(0);

  // Modal state
  const [selectedStory, setSelectedStory] = useState<{ story: SideStory; arc: ChapterArc } | null>(null);

  const flipTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const isReduced = Boolean(reducedMotion || isDomReducedMotion());

  useEffect(() => {
    return () => {
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg("");
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  const triggerLockedFeedback = useCallback(
    (key: string) => {
      setShakingKey(null);
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      const kick = () => {
        setShakingKey(key);
        shakeTimerRef.current = window.setTimeout(() => {
          setShakingKey(null);
          shakeTimerRef.current = null;
        }, 400);
      };
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(kick);
      } else {
        kick();
      }
      showToast(LOCKED_CHAPTER_TOAST);
    },
    [showToast]
  );

  const triggerPageFlip = useCallback(
    (dir: "next" | "prev") => {
      playPageTurn();
      if (isReduced) {
        setFlipDir(null);
        return;
      }
      setFlipDir(dir);
      if (flipTimerRef.current !== null) window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = window.setTimeout(() => {
        setFlipDir(null);
        flipTimerRef.current = null;
      }, 580);
    },
    [isReduced]
  );

  const navigateTo = useCallback(
    (nextStage: MemoirStage, nextChapterIdx = viewingChapterIdx, dir?: "next" | "prev") => {
      if (nextStage === "chapter" && chapters.length === 0) return;
      if (dir) triggerPageFlip(dir);
      setPeekVisible(false);
      setIsZoomed(false);
      setViewingChapterIdx(nextChapterIdx);
      setStage(nextStage);
    },
    [chapters.length, triggerPageFlip, viewingChapterIdx]
  );

  const isOnPreviousPage =
    bookBound && !showCover && !storyCompleted &&
    chapters.length > 0 &&
    (stage === "toc" || (stage === "chapter" && viewingChapterIdx !== activeChapterIdx));

  useEffect(() => {
    if (!isOnPreviousPage) {
      setPeekVisible(false);
      return;
    }
    const delay = Math.max(4500, peekSnoozeUntil - Date.now());
    const timer = window.setTimeout(() => setPeekVisible(true), delay);
    return () => window.clearTimeout(timer);
  }, [isOnPreviousPage, peekSnoozeUntil, stage, viewingChapterIdx, activeChapterIdx]);

  const handleAdvanceLumi = useCallback(() => {
    const ch = chapters[activeChapterIdx];
    if (!ch || storyCompleted) return;

    if (stage !== "chapter" || viewingChapterIdx !== activeChapterIdx) {
      navigateTo("chapter", activeChapterIdx, "next");
      return;
    }

    const revealed = revealedCountByChapter[activeChapterIdx] ?? 0;

    if (revealed < ch.arcs.length) {
      const nextArc = ch.arcs[revealed];
      setRevealedCountByChapter((prev) => prev.map((c, i) => (i === activeChapterIdx ? c + 1 : c)));
      if (nextArc) {
        setWalkProgress(nextArc.pathT);
        showToast(`Discovered: ${nextArc.title}`);
      }
    } else if (activeChapterIdx < chapters.length - 1) {
      const nextCh = activeChapterIdx + 1;
      const nextChapter = chapters[nextCh];
      setActiveChapterIdx(nextCh);
      setUnlockedChapterIdx((prev) => Math.max(prev, nextCh));
      setRevealedCountByChapter((prev) => prev.map((c, i) => (i === nextCh ? Math.max(1, c) : c)));
      setWalkProgress(startAt(nextChapter));
      navigateTo("chapter", nextCh, "next");
      if (nextChapter) {
        showToast(`Unlocked Chapter ${nextChapter.roman}!`);
      }
    } else {
      const lastT = ch.arcs[ch.arcs.length - 1]?.pathT ?? 1;
      setWalkProgress(lastT);
      setUserPaused(true);
      setStoryCompleted(true);
      setPeekVisible(false);
      setShowExportPrompt(true);
      showToast(`You walked every chapter of ${recapData.year}! Zoom into any arc to revisit.`);
    }
  }, [
    activeChapterIdx,
    chapters,
    storyCompleted,
    navigateTo,
    recapData.year,
    revealedCountByChapter,
    showToast,
    stage,
    viewingChapterIdx,
  ]);

  const handleWalkProgress = useCallback(
    (progress: number) => {
      const ch = chapters[activeChapterIdx];
      if (!ch) return;
      setWalkProgress(progress);
      setRevealedCountByChapter((prev) => {
        const current = prev[activeChapterIdx] ?? 0;
        let nextRevealed = current;
        ch.arcs.forEach((arc, idx) => {
          if (progress >= arc.pathT && nextRevealed < idx + 1) {
            nextRevealed = idx + 1;
          }
        });
        if (nextRevealed === current) return prev;
        return prev.map((c, i) => (i === activeChapterIdx ? nextRevealed : c));
      });
    },
    [activeChapterIdx, chapters]
  );

  const handleNavigateModal = (dir: -1 | 1) => {
    if (!selectedStory) return;
    const { arc, story } = selectedStory;
    const idx = arc.sideStories.findIndex((s) => s.id === story.id);
    const next = arc.sideStories[idx + dir];
    if (next) setSelectedStory({ arc, story: next });
  };

  const viewingChapter = chapters[viewingChapterIdx];
  const activeChapter = chapters[activeChapterIdx];
  const isViewingActiveChapter = stage === "chapter" && viewingChapterIdx === activeChapterIdx;
  const isStoryPlaying =
    isViewingActiveChapter && !showCover && !storyCompleted && !userPaused && !isZoomed && !selectedStory && !isReduced;

  const saveCoverTitle = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextTitle = coverTitleDraft.trim().replace(/\s+/g, " ").slice(0, 46);
    if (!nextTitle) {
      setCoverRenameError("Enter a title for your storybook.");
      return;
    }
    setSavingCoverTitle(true);
    setCoverRenameError("");
    try {
      await onPersistTitle?.(nextTitle);
      setBookTitle(nextTitle);
      setRenamingCover(false);
    } catch (error) {
      setCoverRenameError(error instanceof Error ? error.message : "Could not save your storybook title.");
    } finally {
      setSavingCoverTitle(false);
    }
  };

  const closeCover = () => {
    setRenamingCover(false);
    setShowCover(false);
    if (!storyCompleted) setUserPaused(false);
  };

  const jumpToCurrentPosition = () => {
    setShowCover(false);
    setRenamingCover(false);
    setPeekVisible(false);
    if (!storyCompleted) setUserPaused(false);
    if (chapters.length) {
      const alreadyThere = stage === "chapter" && viewingChapterIdx === activeChapterIdx;
      navigateTo("chapter", activeChapterIdx, alreadyThere ? undefined : "next");
    }
  };

  useEffect(() => {
    if (!isStoryPlaying || !activeChapter?.arcs.length) return;
    const last = activeChapter.arcs.at(-1)!;
    if (revealedCountByChapter[activeChapterIdx] < activeChapter.arcs.length ||
        walkProgress < last.pathT - 0.002) return;
    const timer = window.setTimeout(handleAdvanceLumi, 1200);
    return () => window.clearTimeout(timer);
  }, [isStoryPlaying, activeChapter, activeChapterIdx, revealedCountByChapter, walkProgress, handleAdvanceLumi]);

  const exportButton = offline ? null : <button type="button" className="lm-btn-primary"
    onClick={() => setShowExportPrompt(true)}>Export HTML</button>;
  const storyStatusLabel = storyCompleted ? "Story complete" : !isViewingActiveChapter
    ? `Paused · Lumi is on Ch. ${activeChapter?.roman ?? "I"}`
    : isZoomed
    ? "Paused while exploring map"
    : selectedStory
    ? "Paused while reading moment"
    : isReduced
    ? "Manual step · Reduced motion"
    : userPaused
    ? "Paused"
    : "Walking forward…";
  const walkSpeedLabel = (Number.isInteger(walkSpeed) ? String(walkSpeed) : walkSpeed.toFixed(1)) + "×";
  const readerTopbar = onClose && (
    <div className="lm-reader-topbar">
      <button type="button" className="lm-btn-ghost" onClick={onClose}>
        ← Back to Journey
      </button>
      {bookBound && (
        <button
          type="button"
          className="lm-btn-primary"
          onClick={jumpToCurrentPosition}
          disabled={chapters.length === 0}
        >
          Jump to Lumi
        </button>
      )}
    </div>
  );

  if (showCover && bookBound) {
    return (
      <div className={`lm-app-shell${isReduced ? " is-reduced-motion" : ""}`}>
        {readerTopbar}
        <main className="lm-storybook-cover-layout">
          <button
            type="button"
            className="lm-storybook-cover"
            onClick={closeCover}
            aria-label={`Open ${bookTitle}`}
          >
            <span className="lm-storybook-cover-kicker">AuraJournal · {recapData.year}</span>
            <span className="lm-storybook-cover-ornament" aria-hidden="true">✦</span>
            <LumiRecapSvg
              variant="lantern"
              size={136}
              reducedMotion={isReduced}
              ariaLabel="Lumi holding a lantern"
            />
            <span className="lm-storybook-cover-title">{bookTitle}</span>
            <span className="lm-storybook-cover-subtitle">Your year, held in pages</span>
            <span className="lm-storybook-cover-open">Open Storybook <span aria-hidden="true">→</span></span>
          </button>

          {renamingCover ? (
            <form className="lm-cover-rename" onSubmit={saveCoverTitle}>
              <label htmlFor="lm-cover-title">Rename your storybook</label>
              <input
                id="lm-cover-title"
                value={coverTitleDraft}
                maxLength={46}
                onChange={(event) => setCoverTitleDraft(event.currentTarget.value)}
                autoFocus
              />
              {coverRenameError && <p role="alert">{coverRenameError}</p>}
              <div className="lm-cover-actions">
                <button
                  type="button"
                  className="lm-btn-ghost"
                  onClick={() => {
                    setRenamingCover(false);
                    setCoverRenameError("");
                  }}
                >
                  Cancel
                </button>
                <button type="submit" className="lm-btn-primary" disabled={savingCoverTitle}>
                  {savingCoverTitle ? "Saving…" : "Save title"}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="lm-btn-ghost lm-storybook-cover-rename-button"
              onClick={() => {
                setCoverTitleDraft(bookTitle);
                setCoverRenameError("");
                setRenamingCover(true);
              }}
            >
              Rename
            </button>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className={`lm-app-shell${isReduced ? " is-reduced-motion" : ""}`}>
      {readerTopbar}
      {showExportPrompt && <ExportDialog bookTitle={bookTitle} recapData={recapData}
        chapters={chapters} onClose={() => setShowExportPrompt(false)} />}
      {stage === "creation" && (
        <BookCreationSequence
          recommendedTitles={recapData.recommendedTitles}
          initialTitle={initialTitle || undefined}
          personalizeTitles={Boolean(userId && !offline)}
          statsSummary={`${recapData.pagesWritten} pages · ${chapters.length} chapters`}
          year={recapData.year}
          pagesWritten={recapData.pagesWritten}
          chapterCount={chapters.length}
          recapData={recapData}
          chapters={chapters}
          reducedMotion={isReduced}
          onBackToRecap={onBackToRecap}
          onBookOpened={async (chosenTitle) => {
            await onPersistTitle?.(chosenTitle);
            setBookTitle(chosenTitle);
            setBookBound(true);
            setStage("toc");
            triggerPageFlip("next");
          }}
        />
      )}

      {(stage === "toc" || stage === "chapter") && (
        <>
          {/* IG/FB Segmented Story Bar above the bound Storybook */}
          {stage === "chapter" && viewingChapter && (
            <div className="lm-story-bar-wrap is-active">
              <div className="lm-story-bar-meta">
                <div className="lm-story-bar-status">
                  <span className="lm-story-chapter-label">
                    Chapter {viewingChapter.roman} · {viewingChapter.title}
                  </span>
                  <span className="lm-story-sep" aria-hidden="true">·</span>
                  <span className="lm-story-state-badge">{storyStatusLabel}</span>
                </div>
                <div className="lm-story-bar-actions">
                  <label className="lm-story-speed-control">
                    <span>Lumi speed</span>
                    <input
                      type="range"
                      min="0.5"
                      max="3"
                      step="0.1"
                      value={walkSpeed}
                      aria-label="Lumi walking speed"
                      aria-valuetext={walkSpeedLabel}
                      onChange={(event) => setWalkSpeed(Number(event.currentTarget.value))}
                    />
                    <output>{walkSpeedLabel}</output>
                  </label>
                  {storyCompleted ? exportButton : <>
                  <button
                    type="button"
                    className="lm-btn-ghost lm-story-ctrl-btn"
                    onClick={() => {
                      if (!isViewingActiveChapter) {
                        setUserPaused(false);
                        navigateTo("chapter", activeChapterIdx, "next");
                        return;
                      }
                      setUserPaused((p) => !p);
                    }}
                  >
                    {userPaused || !isViewingActiveChapter ? "▶ Resume" : "⏸ Pause"}
                  </button>
                  <button
                    type="button"
                    className="lm-btn-primary lm-story-ctrl-btn"
                    onClick={handleAdvanceLumi}
                  >
                    Next Arc →
                  </button>
                  </>}
                </div>
              </div>
              <div
                className="lm-story-segments"
                role="progressbar"
                aria-label={`Chapter ${viewingChapter.roman} progress`}
                aria-valuemin={0}
                aria-valuemax={viewingChapter.arcs.length}
                aria-valuenow={revealedCountByChapter[viewingChapterIdx] ?? 0}
              >
                {viewingChapter.arcs.map((arc, idx) => {
                  const revealed = revealedCountByChapter[viewingChapterIdx] ?? 0;
                  let fillPct = 0;
                  if (!isViewingActiveChapter) {
                    fillPct = idx < revealed ? 100 : 0;
                  } else if (idx < revealed - 1 || walkProgress >= arc.pathT) {
                    fillPct = 100;
                  } else if (idx === revealed - 1 || walkProgress > (idx === 0 ? 0 : viewingChapter.arcs[idx - 1].pathT)) {
                    const prevT = idx === 0 ? 0 : viewingChapter.arcs[idx - 1].pathT;
                    const frac = (walkProgress - prevT) / Math.max(0.01, arc.pathT - prevT);
                    fillPct = Math.max(0, Math.min(100, Math.round(frac * 100)));
                  }
                  return (
                    <div key={arc.id} className="lm-story-seg">
                      <div className="lm-story-seg-fill" style={{ width: `${fillPct}%` }} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="lm-book-outer-anchor">
            {/* 3-Layer Sibling Peeking Lumi (direct sibling of .lm-book-frame, outside overflow:hidden) */}
            <PeekingLumi
              visible={peekVisible && !storyCompleted}
              activeChapterRoman={activeChapter?.roman ?? "I"}
              reducedMotion={isReduced}
              onContinue={() => {
                setPeekVisible(false);
                navigateTo("chapter", activeChapterIdx, "next");
              }}
              onSnooze={() => {
                setPeekVisible(false);
                setPeekSnoozeUntil(Date.now() + 10000);
              }}
            />

            <div className="lm-book-frame lm-recap-book-frame">
              <div className="lm-book-paper-deck lm-recap-paper-deck">
                <div className="lm-book-spread lm-recap-spread">
                  {stage !== "chapter" && <div className="lm-spine-gutter" aria-hidden="true" />}
                  {flipDir && (
                    <div className={`lm-page-flip-overlay is-${flipDir}`} aria-hidden="true">
                      <div className={`lm-flip-leaf lm-flip-${flipDir}`} />
                    </div>
                  )}

                  {stage === "toc" && (
                    <div className="lm-toc-spread">
                      <div className="lm-text-center">
                        <span className="lm-page-kicker">TABLE OF CONTENTS · READ-ONLY</span>
                        <h2 className="lm-section-heading">{bookTitle}</h2>
                        {chapters.length > 0 && (
                          <p className="lm-muted-sub">
                            {chapters.length} chapters formed from your {recapData.pagesWritten} journal entries · titles
                            are woven from your year&apos;s context
                          </p>
                        )}
                      </div>

                      {chapters.length === 0 ? (
                        <div className="lm-toc-empty" role="status">
                          No journal entries were recorded in {recapData.year}. Your storybook is ready for its first page.
                        </div>
                      ) : (
                        <div className="lm-toc-grid">
                          {chapters.map((ch, idx) => {
                            const locked = idx > unlockedChapterIdx;
                            const isLive = !storyCompleted && idx === activeChapterIdx;
                            const badgeTone = isLive ? "live" : locked ? "locked" : "seen";
                            const cardKey = `toc-${ch.id}`;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                aria-disabled={locked}
                                className={`lm-toc-card ${locked ? "is-locked" : ""} ${
                                  shakingKey === cardKey ? "shake" : ""
                                }`}
                                onClick={() => {
                                  if (locked) {
                                    triggerLockedFeedback(cardKey);
                                    return;
                                  }
                                  navigateTo("chapter", idx, "next");
                                }}
                              >
                                <div className="lm-toc-thumb">
                                  <MemoirEntryArt imageUrl={ch.arcs.find(arc => arc.imageUrl)?.imageUrl} sceneType={ch.arcs[0]?.sceneType ?? "wandering"} alt={ch.title} />
                                </div>
                                <div className="lm-toc-card-body">
                                  <div className="lm-toc-card-top">
                                    <span className="lm-page-kicker">
                                      Ch. {ch.roman} · {ch.dateRange}
                                    </span>
                                    <span className={`lm-toc-badge is-${badgeTone} ${badgeTone}`}>
                                      {storyCompleted ? "✓ Complete" : isLive ? "Lumi here ●" : locked ? "🔒 Locked" : "✓ Seen"}
                                    </span>
                                  </div>
                                  <div className="lm-toc-title">{ch.title}</div>
                                  <div className="lm-toc-meta">
                                    {ch.entryCount} entries · {ch.arcs.length} arcs
                                  </div>
                                  {ch.tags.length > 0 && (
                                    <div className="lm-toc-tags">
                                      {ch.tags.slice(0, 3).map((tag) => (
                                        <span key={tag} className="lm-toc-tag">
                                          {tag}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="lm-text-center">
                        {storyCompleted && exportButton}
                        {chapters.length > 0 ? (
                          <button
                            type="button"
                            className="lm-btn-primary"
                            onClick={() => navigateTo("chapter", activeChapterIdx, "next")}
                          >
                            {offline ? "Read from Chapter I →" : `Continue Chapter ${activeChapter?.roman ?? "I"} with Lumi →`}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="lm-btn-ghost"
                            onClick={() => onBackToRecap?.()}
                          >
                            {offline ? "Return to cover" : "Return to recap"}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {stage === "chapter" && viewingChapter && (
                    <MapZoomCanvas
                      key={viewingChapter.id}
                      chapter={viewingChapter}
                      revealedArcCount={revealedCountByChapter[viewingChapterIdx] ?? 0}
                      activeArcIndex={Math.max(0, (revealedCountByChapter[viewingChapterIdx] ?? 1) - 1)}
                      initialWalkProgress={isViewingActiveChapter ? walkProgress : undefined}
                      storyCompleted={storyCompleted}
                      isActiveChapter={isViewingActiveChapter}
                      walkSpeed={walkSpeed}
                      isStoryPlaying={isStoryPlaying}
                      reducedMotion={isReduced}
                      onWalkProgress={handleWalkProgress}
                      onSelectStory={(story, arc) => setSelectedStory({ story, arc })}
                      onAdvanceLumi={handleAdvanceLumi}
                      onBackToContents={() => navigateTo("toc", viewingChapterIdx, "prev")}
                      onZoomStateChange={setIsZoomed}
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Right-Edge Bookmark Rail (direct sibling inside .lm-book-outer-anchor) */}
            {bookBound && (
              <nav className="lm-bookmark-rail" aria-label="Book sections">
                <button
                  type="button"
                  className="lm-bm-tab"
                  onClick={() => {
                    setPeekVisible(false);
                    setIsZoomed(false);
                    setUserPaused(true);
                    setRenamingCover(false);
                    setShowCover(true);
                  }}
                >
                  <span>Cover</span>
                </button>
                <button
                  type="button"
                  className={`lm-bm-tab ${!showCover && stage === "toc" ? "is-active" : ""}`}
                  onClick={() => {
                    setShowCover(false);
                    if (stage !== "toc") navigateTo("toc", viewingChapterIdx, "prev");
                  }}
                >
                  <span>Contents</span>
                </button>
                {chapters.map((ch, idx) => {
                  const locked = idx > unlockedChapterIdx;
                      const active = stage === "chapter" && viewingChapterIdx === idx;
                  const isLumiHere = !storyCompleted && idx === activeChapterIdx;
                  const tabKey = `bm-${ch.id}`;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      aria-disabled={locked}
                      className={`lm-bm-tab ${active ? "is-active" : ""} ${locked ? "is-locked" : ""} ${
                        shakingKey === tabKey ? "shake" : ""
                      }`}
                      onClick={() => {
                        if (locked) {
                          triggerLockedFeedback(tabKey);
                          return;
                        }
                        setShowCover(false);
                        setUserPaused(false);
                        if (stage === "chapter" && viewingChapterIdx === idx) return;
                        const dir = stage === "toc" || idx > viewingChapterIdx ? "next" : "prev";
                        navigateTo("chapter", idx, dir);
                      }}
                    >
                      <span>Ch. {ch.roman}</span>
                      {locked ? (
                        <span aria-hidden="true">🔒</span>
                      ) : storyCompleted ? <span>✓ Seen</span> : isLumiHere ? (
                        <span className="lm-bm-dot" title="Lumi is here" />
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        </>
      )}

      <StoryModal
        story={selectedStory?.story ?? null}
        arc={selectedStory?.arc ?? null}
        reducedMotion={isReduced}
        onClose={() => setSelectedStory(null)}
        onNavigate={handleNavigateModal}
      />

      {toastMsg && (
        <div className="lm-toast is-visible" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
};

export default LivingMemoirApp;
