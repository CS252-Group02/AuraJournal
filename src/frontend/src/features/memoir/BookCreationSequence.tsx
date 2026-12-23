import React, { useEffect, useMemo, useRef, useState } from "react";
import { LumiRecapSvg } from "./LumiRecapSvg";
import { suggestMemoirBookTitles } from "./memoirApi";
import type { MemoirChapter, RecapData } from "./types";

export type CreationPhase = "naming" | "writing" | "morph-to-tada" | "tada" | "opening";

export interface BookCreationSequenceProps {
  recommendedTitles: string[];
  initialTitle?: string;
  personalizeTitles?: boolean;
  statsSummary: string;
  year: number;
  pagesWritten: number;
  chapterCount: number;
  recapData?: RecapData;
  chapters?: MemoirChapter[];
  reducedMotion?: boolean;
  onBookOpened: (chosenTitle: string) => void | Promise<void>;
  onBackToRecap?: () => void;
}

function isDomReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement?.getAttribute("data-motion") === "reduced") {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

function clampTitle(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  if (clean.length <= 46) return clean;
  return `${clean.slice(0, 45).trimEnd()}…`;
}

function buildTitleBatches(
  recommendedTitles: string[],
  year: number,
  pagesWritten: number,
  chapterCount: number,
  recapData?: RecapData,
  chapters?: MemoirChapter[]
): string[][] {
  const batch0 = recommendedTitles
    .map(clampTitle)
    .filter(Boolean)
    .slice(0, 3);
  while (batch0.length < 3) {
    const fallbacks = [
      `My ${year} Journal`,
      `Lanterns Along the ${year} Trail`,
      `The ${year} Living Memoir`,
    ];
    const next = clampTitle(fallbacks[batch0.length] ?? `${year} Pages`);
    if (!batch0.includes(next)) batch0.push(next);
    else batch0.push(`Pages of ${year} · Vol. ${batch0.length + 1}`);
  }

  const archetypeBase = recapData?.persona?.archetype?.replace(/^The\s+/i, "") || "Quiet";
  const firstCh = chapters?.[0]?.title;
  const lastCh = chapters && chapters.length > 1 ? chapters[chapters.length - 1]?.title : undefined;
  const favHour = recapData?.favoriteHour && recapData.favoriteHour !== "—" ? recapData.favoriteHour : null;

  const candidatesBatch1 = [
    firstCh && lastCh ? `From ${firstCh} to ${lastCh}` : `Between Dusk & ${year} Pages`,
    `${archetypeBase} Pages of ${year}`,
    `${pagesWritten} Landmarks in ${chapterCount || 1} Chapters`,
  ].map(clampTitle);

  const candidatesBatch2 = [
    favHour ? `Pages Written Around ${favHour}` : `Lanterns Along the ${year} Trail`,
    `${year} in Quiet Chapters`,
    `${year} Storybook · ${pagesWritten} Pages`,
  ].map(clampTitle);

  const seen = new Set(batch0);
  const dedupeBatch = (items: string[], fallbackPool: string[]) => {
    const out: string[] = [];
    for (const item of [...items, ...fallbackPool]) {
      const clamped = clampTitle(item);
      if (clamped && !seen.has(clamped)) {
        seen.add(clamped);
        out.push(clamped);
      }
      if (out.length === 3) break;
    }
    while (out.length < 3) {
      out.push(clampTitle(`${year} Memoir · Edition ${out.length + 1}`));
    }
    return out;
  };

  const batch1 = dedupeBatch(candidatesBatch1, [
    `The ${year} Ledger`,
    `Notes Along the ${year} Trail`,
    `Pages Kept in ${year}`,
  ]);
  const batch2 = dedupeBatch(candidatesBatch2, [
    `Moonlit Vellum · ${year}`,
    `Chapters of ${year}`,
    `A ${year} Keepsake`,
  ]);

  return [batch0, batch1, batch2];
}

const SLIP_OFFSETS = [
  { sx: "-115px", sy: "-45px", sr: "-14deg", delay: "0s" },
  { sx: "118px", sy: "-38px", sr: "16deg", delay: "0.55s" },
  { sx: "-88px", sy: "-92px", sr: "-8deg", delay: "1.1s" },
  { sx: "94px", sy: "-86px", sr: "11deg", delay: "1.55s" },
];

/**
 * Choreographs the smooth continuous transition:
 *   naming -> writing (~3.2s) -> morph-to-tada (0.65s) -> tada -> 3D opening (0.92s) -> TOC
 * Keeps the morph-to-tada -> tada timer in its own useEffect so writing cleanup never cancels it,
 * and collapses delays cleanly under reduced motion.
 */
export const BookCreationSequence: React.FC<BookCreationSequenceProps> = ({
  recommendedTitles,
  initialTitle,
  personalizeTitles = false,
  statsSummary,
  year,
  pagesWritten,
  chapterCount,
  recapData,
  chapters,
  reducedMotion = false,
  onBookOpened,
  onBackToRecap,
}) => {
  const [personalized, setPersonalized] = useState<string[] | null>(null);
  const titleBatches = useMemo(
    () => buildTitleBatches(personalized ?? recommendedTitles, year, pagesWritten, chapterCount, recapData, chapters),
    [personalized, recommendedTitles, year, pagesWritten, chapterCount, recapData, chapters]
  );

  const [batchIndex, setBatchIndex] = useState(0);
  const [titleChoice, setTitle] = useState<string | undefined>(initialTitle);
  const [phase, setPhase] = useState<CreationPhase>("naming");
  const [writeStep, setWriteStep] = useState(0);
  const [barStarted, setBarStarted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const openTimerRef = useRef<number | null>(null);

  const isReduced = Boolean(reducedMotion || isDomReducedMotion());
  const currentChoices = titleBatches[batchIndex % titleBatches.length];
  const defaultTitle = titleBatches[0][0] || `My ${year} Journal`;
  const title = titleChoice ?? defaultTitle;
  const effectiveTitle = title.trim() || defaultTitle;

  useEffect(() => {
    if (phase !== "naming" || !personalizeTitles || initialTitle || !pagesWritten) return;
    const controller = new AbortController();
    // Cancel the deferred request if React immediately remounts the effect.
    const timer = window.setTimeout(() => {
      void suggestMemoirBookTitles(year, controller.signal).then(({ titles }) => {
        if (!controller.signal.aborted && Array.isArray(titles)
          && titles.length === 3 && titles.every(item => typeof item === "string" && item.trim())) {
          setPersonalized(titles);
        }
      }).catch(() => { /* Local titles remain available. */ });
    }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [phase, personalizeTitles, initialTitle, pagesWritten, year]);

  const writeSteps = [
    `Gathering ${pagesWritten} pages from ${year}…`,
    `Weaving ${chapterCount} journal-context chapters…`,
    "Embossing your title in antique brass…",
  ];

  useEffect(() => {
    if (phase !== "writing") {
      if (phase === "naming") setBarStarted(false);
      return;
    }

    if (isReduced) {
      setWriteStep(2);
      setBarStarted(true);
      const fast = window.setTimeout(() => setPhase("morph-to-tada"), 0);
      return () => window.clearTimeout(fast);
    }

    const raf = window.requestAnimationFrame(() => setBarStarted(true));
    const t1 = window.setTimeout(() => setWriteStep(1), 1050);
    const t2 = window.setTimeout(() => setWriteStep(2), 2150);
    const t3 = window.setTimeout(() => setPhase("morph-to-tada"), 3200);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [phase, isReduced]);

  useEffect(() => {
    if (phase !== "morph-to-tada") return;
    const timer = window.setTimeout(() => setPhase("tada"), isReduced ? 16 : 650);
    return () => window.clearTimeout(timer);
  }, [phase, isReduced]);

  useEffect(() => () => {
    if (openTimerRef.current !== null) window.clearTimeout(openTimerRef.current);
  }, []);

  const handleOpenBook = () => {
    if (saving || openTimerRef.current !== null) return;
    setSaveError("");
    setPhase("opening");

    const finishOpen = async () => {
      try {
        setSaving(true);
        await onBookOpened(effectiveTitle);
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Could not save your storybook title. Try again.");
        setPhase("tada");
      } finally {
        setSaving(false);
        openTimerRef.current = null;
      }
    };

    if (isReduced) {
      void finishOpen();
      return;
    }

    openTimerRef.current = window.setTimeout(finishOpen, 920);
  };

  const handleCycleTitles = () => {
    const nextIdx = (batchIndex + 1) % titleBatches.length;
    setBatchIndex(nextIdx);
  };

  return (
    <div className={`lm-creation-stage phase-${phase}${isReduced ? " is-reduced-motion" : ""}`}>
      {phase === "naming" && (
        <div className="lm-naming-spread">
          <div className="lm-naming-left">
            <div className="lm-naming-top">
              <span className="lm-page-kicker">STEP 1 · NAME YOUR {year} MEMOIR</span>
              {onBackToRecap && (
                <button type="button" className="lm-btn-ghost lm-naming-back" onClick={onBackToRecap}>
                  ← Back to Annual Recap
                </button>
              )}
            </div>

            <div className="lm-naming-intro">
              <div className="lm-naming-lumi">
                <LumiRecapSvg variant="lantern" reducedMotion={isReduced} ariaLabel="Lumi holding a lantern" />
              </div>
              <div>
                <h2 className="lm-section-heading">What shall we title your book?</h2>
                <p className="lm-muted-sub">Pick a suggested title or write your own.</p>
              </div>
            </div>

            <div className="lm-naming-list">
              {currentChoices.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`lm-title-choice ${title === opt ? "is-selected" : ""}`}
                  onClick={() => setTitle(opt)}
                >
                  <span>{opt}</span>
                  <span className="lm-title-check" aria-hidden="true">
                    {title === opt ? "✓" : ""}
                  </span>
                </button>
              ))}
              <div className="lm-title-input-row">
                <input
                  type="text"
                  value={title}
                  maxLength={46}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Or type your own memoir title…"
                  aria-label="Custom memoir title"
                  className="lm-title-input"
                />
                <button
                  type="button"
                  className="lm-btn-ghost lm-more-titles-btn"
                  onClick={handleCycleTitles}
                >
                  ↻ 3 more
                </button>
              </div>
              <button
                type="button"
                className="lm-btn-primary"
                onClick={() => {
                  setTitle(effectiveTitle);
                  setWriteStep(0);
                  setBarStarted(false);
                  setPhase("writing");
                }}
              >
                Let Lumi Write &amp; Bind My Book →
              </button>
            </div>
          </div>

          <div className="lm-naming-right">
            <div className="lm-mini-cover-preview">
              <span className="lm-cover-kicker">AURAJOURNAL · {year}</span>
              <div className="lm-mini-cover-center">
                <span className="lm-cover-ornament" aria-hidden="true">✦</span>
                <h3 className="lm-mini-cover-title">{effectiveTitle}</h3>
                <p className="lm-mini-cover-meta">{statsSummary}</p>
              </div>
              <span className="lm-mini-cover-edition">EDITION OF ONE</span>
            </div>
          </div>
        </div>
      )}

      {phase !== "naming" && (
        <div className="lm-morph-theatre">
          {/* Layer A: Writing Ledger (smoothly closes & dissolves into the hardcover) */}
          <div className="lm-writing-layer">
            <div className="lm-writing-stage-art">
              {SLIP_OFFSETS.map((slip, idx) => (
                <div
                  key={idx}
                  className="lm-floating-slip"
                  aria-hidden="true"
                  style={
                    {
                      "--sx": slip.sx,
                      "--sy": slip.sy,
                      "--sr": slip.sr,
                      animationDelay: slip.delay,
                    } as React.CSSProperties
                  }
                />
              ))}
              <div className="lm-writing-lumi">
                <LumiRecapSvg variant="writing" reducedMotion={isReduced} ariaLabel="Lumi writing your memoir" />
              </div>
            </div>
            <p className="lm-writing-status">{writeSteps[writeStep]}</p>
            <p className="lm-writing-sub">
              Lumi is weaving your journal context into {chapterCount} illustrated chapters
            </p>
            <div className="lm-writing-bar">
              <div
                className={`lm-writing-bar-fill ${barStarted ? "is-filling" : ""}`}
                style={{ width: barStarted || phase !== "writing" ? "100%" : "0%" }}
              />
            </div>
          </div>

          {/* Layer B: Embossed Hardcover + Celebrating Lumi (Ta-da! -> 3D Book Open) */}
          <div className="lm-tada-scene">
            <div className="lm-tada-book-rig">
              <div className="lm-tada-book-pages" aria-hidden="true">
                Table of Contents…
              </div>
              <div className="lm-tada-book-wrapper">
                <div className="lm-tada-cover">
                  <span className="lm-foil-shimmer" aria-hidden="true" />
                  <span className="lm-cover-kicker">ANNUAL EDITION · {year}</span>
                  <div className="lm-tada-cover-center">
                    <span className="lm-cover-ornament" aria-hidden="true">✦</span>
                    <h2 className="lm-cover-title">{effectiveTitle}</h2>
                    <p className="lm-cover-meta">{statsSummary}</p>
                  </div>
                  {phase === "tada" && (
                    <button
                      type="button"
                      className="lm-open-book-btn"
                      disabled={saving}
                      onClick={handleOpenBook}
                    >
                      {saving ? "Saving title…" : "Open Your Storybook →"}
                    </button>
                  )}
                  {saveError && (
                    <p className="lm-title-save-error" role="alert">
                      {saveError}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="lm-tada-lumi-celebrate">
              <div className="lm-tada-lumi-slot">
                <LumiRecapSvg variant="star" reducedMotion={isReduced} ariaLabel="Lumi celebrating" />
              </div>
              <span className="lm-tada-heading">Ta-da!</span>
              <p className="lm-tada-sub">Your {year} memoir is bound and glowing.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
