import React, { useEffect, useMemo, useRef, useState } from "react";
import LumiMascot from "../../components/lumi/LumiMascot.jsx";
import { apiPng } from "../../lib/api.js";
import { playPageTurn } from "../../lib/pageTurnSound.js";
import { LumiRecapSvg } from "../memoir/LumiRecapSvg";
import { personalizeWriterPersona } from "./recapApi.js";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const PRIMARY_CATEGORY_DEFAULTS = [
  { id: "personal", name: "Personal", color: "#d5a349" },
  { id: "study", name: "Study", color: "#4e7d8a" },
  { id: "work", name: "Work", color: "#2f5640" },
  { id: "habits", name: "Habits", color: "#c66f4b" },
  { id: "other", name: "Other", color: "#7d7396" },
];

const CATEGORY_FALLBACK_PERSONAS = {
  personal: {
    title: "The Quiet Observer",
    description:
      "You use your pages as a steady mirror for everyday feelings, small details, and honest self-reflection.",
  },
  study: {
    title: "The Curious Scholar",
    description:
      "Your notebook reads like a workshop of ideas—capturing questions, notes, and things learned along the way.",
  },
  work: {
    title: "The Steadfast Builder",
    description:
      "You return to your pages to sort priorities, steady your focus, and carry long-term craft forward.",
  },
  habits: {
    title: "The Rhythm Keeper",
    description:
      "Small daily anchors guide your writing—turning routines and check-ins into lasting momentum.",
  },
  other: {
    title: "The Open Chronicler",
    description:
      "You keep room for surprises on the page, jotting down whatever mood or moment arrives unannounced.",
  },
  uncategorized: {
    title: "The Unbound Diarist",
    description:
      "You write freely without waiting for labels, letting each page take shape on its own terms.",
  },
};

const EMPTY_DAY_RHYTHM = [
  { label: "Dawn", percent: 0, isPrimary: false },
  { label: "Midday", percent: 0, isPrimary: false },
  { label: "Dusk", percent: 0, isPrimary: false },
  { label: "Night", percent: 0, isPrimary: false },
];

const DONUT_RADIUS = 50;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

const DEFAULT_RECAP_DATA = {
  year: 2026,
  totalPages: 148,
  activeDays: 126,
  totalWords: 42310,
  longestStreak: 19,
  longestStreakRange: "Oct 3 – Oct 21",
  monthlyCounts: [8, 10, 14, 11, 9, 13, 12, 15, 11, 21, 13, 11],
  peakHourLabel: "10:40 PM",
  peakWindowLabel: "Quiet night writer",
  dayRhythm: [
    { label: "Dawn", percent: 18, isPrimary: false },
    { label: "Midday", percent: 14, isPrimary: false },
    { label: "Dusk", percent: 26, isPrimary: false },
    { label: "Night", percent: 42, isPrimary: true },
  ],
  categories: [
    { id: "personal", name: "Personal", percent: 38, count: 56, color: "#d5a349" },
    { id: "study", name: "Study", percent: 24, count: 36, color: "#4e7d8a" },
    { id: "work", name: "Work", percent: 18, count: 27, color: "#2f5640" },
    { id: "habits", name: "Habits", percent: 12, count: 18, color: "#c66f4b" },
    { id: "other", name: "Other", percent: 8, count: 11, color: "#7d7396" },
  ],
  writerPersona: {
    title: "The Quiet Observer",
    description:
      "You use your pages as a steady mirror for everyday feelings, small details, and honest self-reflection.",
    dominantCategory: "personal",
    source: "fallback",
    cached: false,
  },
  archetypeTitle: "The Lantern Keeper",
  archetypeLine: "You returned after dark to turn ordinary days into quiet pages.",
};

const SPREAD_LUMI_POSES = {
  0: "recap",
  1: "streak",
};

function clampSpread(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(4, Math.trunc(num)));
}

function isEditableTarget(target) {
  if (!target || typeof target !== "object") return false;
  if (target.isContentEditable) return true;
  if (typeof target.closest !== "function") return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable], [contenteditable="true"]'));
}

function isInteractiveTarget(target) {
  if (!target || typeof target !== "object") return false;
  if (target.isContentEditable) return true;
  if (typeof target.closest !== "function") return false;
  return Boolean(
    target.closest('button, a, input, textarea, select, [role="button"], [contenteditable], [contenteditable="true"]')
  );
}

function normalizeCategories(rawCategories) {
  const source = Array.isArray(rawCategories) && rawCategories.length > 0
    ? rawCategories
    : PRIMARY_CATEGORY_DEFAULTS.map((cat) => ({ ...cat, percent: 0, count: 0 }));

  const seen = new Set();
  const normalized = [];
  for (const item of source) {
    if (!item || typeof item !== "object" || !item.id) continue;
    const id = String(item.id);
    const count = Number.isFinite(Number(item.count)) ? Number(item.count) : 0;
    const percent = Number.isFinite(Number(item.percent)) ? Number(item.percent) : 0;
    if (id === "uncategorized" && count <= 0) continue;
    seen.add(id);
    const fallbackMeta = PRIMARY_CATEGORY_DEFAULTS.find((c) => c.id === id);
    normalized.push({
      id,
      name: item.name || fallbackMeta?.name || (id === "uncategorized" ? "Uncategorized" : id),
      color: item.color || fallbackMeta?.color || "#9a8f7e",
      count,
      percent,
    });
  }

  for (const primary of PRIMARY_CATEGORY_DEFAULTS) {
    if (!seen.has(primary.id)) {
      normalized.push({ ...primary, count: 0, percent: 0 });
    }
  }
  return normalized;
}

function normalizeDayRhythm(rawDayRhythm, isEmptyYear) {
  if (isEmptyYear) return EMPTY_DAY_RHYTHM;
  if (!Array.isArray(rawDayRhythm) || rawDayRhythm.length === 0) {
    return EMPTY_DAY_RHYTHM;
  }
  return rawDayRhythm.slice(0, 4).map((slot) => ({
    label: String(slot?.label || ""),
    percent: Number.isFinite(Number(slot?.percent)) ? Number(slot.percent) : 0,
    isPrimary: Boolean(slot?.isPrimary),
  }));
}

function buildFallbackPersona(year, totalPages, categories) {
  if (totalPages === 0) {
    return {
      title: "The Quiet Beginning",
      description: `No pages recorded in ${year} yet — your first entry will begin the portrait.`,
      dominantCategory: null,
      source: "fallback",
      cached: false,
    };
  }
  const top = categories.reduce(
    (best, item) => ((item.count > best.count || (item.count === best.count && item.percent > best.percent)) ? item : best),
    categories[0] || { id: "personal", count: 0, percent: 0 }
  );
  const template = CATEGORY_FALLBACK_PERSONAS[top?.id] || CATEGORY_FALLBACK_PERSONAS.personal;
  return {
    title: template.title,
    description: template.description,
    dominantCategory: top?.id || "personal",
    source: "fallback",
    cached: false,
  };
}

function usePrefersReducedMotion(overrideReducedMotion) {
  const [sysReduced, setSysReduced] = useState(false);

  useEffect(() => {
    const check = () => {
      const domReduced =
        typeof document !== "undefined" &&
        document.documentElement?.dataset?.motion === "reduced";
      const mqReduced =
        typeof window !== "undefined" &&
        Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      setSysReduced(domReduced || mqReduced);
    };
    check();
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener?.("change", check);
    return () => mq.removeEventListener?.("change", check);
  }, []);

  return Boolean(overrideReducedMotion || sysReduced);
}

/**
 * Gold-foil scratch-off seal rendered over the archetype card.
 */
function ScratchFoil({ revealed, onReveal, reducedMotion }) {
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const strokeCountRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    strokeCountRef.current = 0;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const width = canvas.width;
    const height = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#dfba6a");
    grad.addColorStop(0.35, "#f2d68d");
    grad.addColorStop(0.65, "#c68e35");
    grad.addColorStop(1, "#e5c171");

    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "rgba(255, 252, 240, 0.22)";
    ctx.lineWidth = 1;
    for (let y = 12; y < height; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y - 6);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(74, 49, 14, 0.72)";
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.fillText("SCRATCH TO REVEAL", width / 2, height / 2 - 4);
    ctx.font = 'italic 15px "Newsreader", Georgia, serif';
    ctx.fillText("your year seal", width / 2, height / 2 + 20);
  }, [revealed]);

  const scratchAt = (clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, Math.PI * 2);
    ctx.fill();

    strokeCountRef.current += 1;
    if (strokeCountRef.current % 10 === 0) {
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let cleared = 0;
      const total = pixels.length / 16;
      for (let i = 3; i < pixels.length; i += 16) {
        if (pixels[i] === 0) cleared += 1;
      }
      if (cleared / total > 0.44) {
        onReveal();
      }
    }
  };

  if (reducedMotion && revealed) return null;

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={360}
      className={`aj-recap__scratch-canvas ${
        revealed ? "aj-recap__scratch-canvas--revealed" : ""
      }`}
      onPointerDown={(e) => {
        drawingRef.current = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        scratchAt(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!drawingRef.current) return;
        scratchAt(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        drawingRef.current = false;
      }}
      onPointerCancel={() => {
        drawingRef.current = false;
      }}
      aria-label="Scratch gold foil to reveal your annual seal"
    />
  );
}

/**
 * AuraJournal AnnualRecapBook
 *
 * @param {Object} props
 * @param {Object} [props.data] - Annual recap payload matching GET /api/recap/annual?year=YYYY
 * @param {boolean} [props.reducedMotion=false]
 * @param {number} [props.initialSpread=0]
 * @param {() => void} [props.onClose]
 * @param {() => void} [props.onStartStorybook]
 * @param {() => void} [props.onOpenMemoir]
 * @param {(persona: Object) => void} [props.onPersonaUpdated]
 */
export default function AnnualRecapBook({
  data,
  reducedMotion = false,
  initialSpread = 0,
  onSpreadChange,
  onClose,
  onStartStorybook,
  onOpenMemoir,
  onPersonaUpdated,
}) {
  const recap = useMemo(() => ({ ...DEFAULT_RECAP_DATA, ...(data || {}) }), [data]);
  const isReduced = usePrefersReducedMotion(reducedMotion);
  const startStorybook = onStartStorybook || onOpenMemoir;

  // 0 = closed cover, 1..4 = open spreads
  const startingSpread = clampSpread(initialSpread);
  const [spread, setSpread] = useState(startingSpread);
  const [displayPages, setDisplayPages] = useState(isReduced ? recap.totalPages : 0);
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState(null);
  const [hoveredCategoryId, setHoveredCategoryId] = useState(null);
  const [sealRevealed, setSealRevealed] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [personaOverride, setPersonaOverride] = useState(null);
  const [personaLoading, setPersonaLoading] = useState(false);
  const prevSpreadRef = useRef(startingSpread);
  const personaAbortRef = useRef(null);

  const totalSpreads = 4;
  const isEmptyYear = Number(recap.totalPages) === 0;

  // Sync spread when initialSpread prop changes
  useEffect(() => {
    const next = clampSpread(initialSpread);
    prevSpreadRef.current = next;
    setSpread(next);
  }, [initialSpread]);

  // Reset AI override when recap year or backend writerPersona changes
  useEffect(() => {
    personaAbortRef.current?.abort();
    setPersonaOverride(null);
    setPersonaLoading(false);
  }, [recap.year, recap.writerPersona]);

  useEffect(() => () => personaAbortRef.current?.abort(), []);

  // Trigger 3D page-flip hop for Lumi on spread transitions
  useEffect(() => {
    if (prevSpreadRef.current === spread) return;
    prevSpreadRef.current = spread;
    playPageTurn();
    onSpreadChange?.(spread);
    if (isReduced) {
      setIsFlipping(false);
      return;
    }
    setIsFlipping(true);
    const timer = setTimeout(() => setIsFlipping(false), 540);
    return () => clearTimeout(timer);
  }, [spread, isReduced]);

  // Keyboard arrow / spacebar navigation (preserving interactive & editable element behaviour)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e) => {
      if (e.key === " ") {
        if (isInteractiveTarget(e.target)) return;
        if (spread < totalSpreads) {
          e.preventDefault();
          setSpread((s) => Math.min(totalSpreads, s + 1));
        }
      } else if (e.key === "ArrowRight") {
        if (isEditableTarget(e.target)) return;
        if (spread < totalSpreads) {
          e.preventDefault();
          setSpread((s) => Math.min(totalSpreads, s + 1));
        }
      } else if (e.key === "ArrowLeft") {
        if (isEditableTarget(e.target)) return;
        if (spread > 0) {
          e.preventDefault();
          setSpread((s) => Math.max(0, s - 1));
        }
      } else if (e.key === "Escape" && onClose) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [spread, onClose]);

  // Animated count-up when Spread 1 opens
  useEffect(() => {
    if (spread !== 1) return;
    if (isReduced) {
      setDisplayPages(recap.totalPages);
      return;
    }
    let rafId = 0;
    const duration = 900;
    const start = performance.now();
    const target = recap.totalPages;

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayPages(Math.round(eased * target));
      if (t < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [spread, recap.totalPages, isReduced]);

  const monthlyCounts = useMemo(
    () => (Array.isArray(recap.monthlyCounts) ? recap.monthlyCounts : Array(12).fill(0)).slice(0, 12),
    [recap.monthlyCounts]
  );
  const maxMonth = Math.max(1, ...monthlyCounts);
  const peakMonthIdx = useMemo(() => {
    let bestIdx = 0;
    for (let i = 1; i < monthlyCounts.length; i += 1) {
      if (monthlyCounts[i] > monthlyCounts[bestIdx]) bestIdx = i;
    }
    return bestIdx;
  }, [monthlyCounts]);

  const monthReadout = useMemo(() => {
    if (hoveredMonthIdx !== null) {
      const count = monthlyCounts[hoveredMonthIdx] ?? 0;
      return `${MONTH_NAMES[hoveredMonthIdx]}: ${count} ${count === 1 ? "page" : "pages"} written`;
    }
    if (isEmptyYear || monthlyCounts.every((c) => c === 0)) {
      return "No pages written yet this year.";
    }
    const peakCount = monthlyCounts[peakMonthIdx] ?? 0;
    return `${MONTH_NAMES[peakMonthIdx]}: ${peakCount} ${peakCount === 1 ? "page" : "pages"} written (peak month)`;
  }, [hoveredMonthIdx, isEmptyYear, monthlyCounts, peakMonthIdx]);

  const dayRhythm = useMemo(
    () => normalizeDayRhythm(data?.dayRhythm ?? recap.dayRhythm, isEmptyYear),
    [data?.dayRhythm, recap.dayRhythm, isEmptyYear]
  );

  const categories = useMemo(
    () => normalizeCategories(data?.categories ?? recap.categories),
    [data?.categories, recap.categories]
  );

  const donutSegments = useMemo(() => {
    if (isEmptyYear) return [];
    let offset = 0;
    return categories
      .filter((cat) => cat.percent > 0)
      .map((cat) => {
        const length = (cat.percent / 100) * DONUT_CIRCUMFERENCE;
        const seg = {
          ...cat,
          dashArray: `${length.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`,
          dashOffset: -offset,
        };
        offset += length;
        return seg;
      });
  }, [categories, isEmptyYear]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === hoveredCategoryId) || null,
    [categories, hoveredCategoryId]
  );

  const fallbackPersona = useMemo(
    () => buildFallbackPersona(recap.year, recap.totalPages, categories),
    [recap.year, recap.totalPages, categories]
  );
  const activePersona = personaOverride || data?.writerPersona || (data ? fallbackPersona : recap.writerPersona);
  const dominantCategoryMeta = useMemo(() => {
    if (isEmptyYear) return null;
    if (activePersona?.dominantCategory) {
      return categories.find((c) => c.id === activePersona.dominantCategory) || null;
    }
    return categories.reduce(
      (best, item) => (!best || item.count > best.count ? item : best),
      null
    );
  }, [activePersona?.dominantCategory, categories, isEmptyYear]);

  const handlePersonalizePersona = async (forceRefresh = false) => {
    if (personaLoading || isEmptyYear) return;
    personaAbortRef.current?.abort();
    const controller = new AbortController();
    personaAbortRef.current = controller;
    setPersonaLoading(true);
    try {
      const nextPersona = await personalizeWriterPersona(recap.year, {
        aiConsent: true,
        forceRefresh,
        signal: controller.signal,
      });
      if (!controller.signal.aborted && nextPersona && nextPersona.title && nextPersona.description) {
        setPersonaOverride(nextPersona);
        onPersonaUpdated?.(nextPersona);
      }
    } catch {
      // Silently preserve deterministic fallback without blocking user progress
    } finally {
      if (!controller.signal.aborted) {
        setPersonaLoading(false);
      }
    }
  };

  const leftStackPx = spread === 0 ? 0 : 4 + spread * 3;
  const rightStackPx = spread === 0 ? 0 : 4 + (totalSpreads - spread) * 3;
  const lumiPose = SPREAD_LUMI_POSES[spread] || "recap";

  const renderLumiHost = (hostVariant) => (
    <div
      className={`aj-recap__lumi-host aj-recap__lumi-host--${hostVariant} ${
        isFlipping ? "is-flipping" : ""
      }`}
      aria-hidden="true"
    >
      <LumiMascot
        pose={lumiPose}
        size={spread === 0 ? 210 : 176}
        assetBasePath="/lumi"
        className="aj-recap__lumi-mascot"
        ariaLabel="Lumi companion"
      />
    </div>
  );

  return (
    <div className={`aj-recap ${isReduced ? "aj-recap--reduced-motion" : ""}`}>
      <header className="aj-recap__topbar">
        {onClose && (
          <button
            type="button"
            className="aj-recap__exit-btn"
            onClick={onClose}
          >
            Back to Journey
          </button>
        )}
      </header>

      <main className="aj-recap__stage">
        {spread === 0 ? (
          <div className="aj-recap__cover-wrap">
            <div className="aj-recap__cover-stage">
              {renderLumiHost("cover")}
              <button
                type="button"
                className="aj-recap__cover"
                onClick={() => setSpread(1)}
                aria-label={`Open ${recap.year} annual recap book`}
              >
                <span className="aj-recap__cover-kicker">Annual Edition</span>
                <div className="aj-recap__cover-emblem">
                  <span className="aj-recap__cover-year">{recap.year}</span>
                  <span className="aj-recap__cover-sub">Your Year in Pages</span>
                </div>
                <span className="aj-recap__cover-cta">
                  Open book
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>
            </div>
            <span className="aj-recap__cover-hint">Click cover or press → to turn pages</span>
          </div>
        ) : (
          <section
            key={spread}
            className="aj-recap__book"
            aria-label={`Annual recap spread ${spread} of ${totalSpreads}`}
          >
            <div
              className="aj-recap__stack aj-recap__stack--left"
              style={{ "--stack-px": `${leftStackPx}px` }}
              aria-hidden="true"
            />
            <div
              className="aj-recap__stack aj-recap__stack--right"
              style={{ "--stack-px": `${rightStackPx}px` }}
              aria-hidden="true"
            />
            <div className="aj-recap__spine" aria-hidden="true" />

            {spread === 1 && renderLumiHost("spread-1")}

            {/* ================= SPREAD 1: Pages & Longest Streak ================= */}
            {spread === 1 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter I · Volume</span>
                  <div className="aj-recap__hero-stat">
                    <div className="aj-recap__big-num">{displayPages}</div>
                    <div className="aj-recap__big-label">pages written</div>
                    <div className="aj-recap__pills">
                      <span className="aj-recap__pill">
                        <strong>{recap.activeDays}</strong> days shown up
                      </span>
                      <span className="aj-recap__pill">
                        <strong>{recap.totalWords.toLocaleString()}</strong> words
                      </span>
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">01</span>
                    <span className="aj-recap__page-num">{recap.year}</span>
                  </div>
                </div>

                <div className="aj-recap__page aj-recap__page--right">
                  <span className="aj-recap__page-kicker">Longest Run</span>
                  <div className="aj-recap__streak-box">
                    <div className="aj-recap__ink-ring">
                      <svg className="aj-recap__ink-svg" viewBox="0 0 260 120" preserveAspectRatio="none" aria-hidden="true">
                        <path
                          className="aj-recap__ink-path"
                          d="M28,62 C26,18 112,8 176,14 C236,20 250,54 238,84 C224,114 128,116 64,108 C18,102 10,74 36,52"
                        />
                      </svg>
                      <span className="aj-recap__streak-val">{recap.longestStreak}</span>
                      <span className="aj-recap__streak-unit">days</span>
                    </div>
                    <span className="aj-recap__streak-dates">{recap.longestStreakRange}</span>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">Unbroken rhythm</span>
                    <span className="aj-recap__page-num">02</span>
                  </div>
                </div>
              </>
            )}

            {/* ================= SPREAD 2: Monthly Rhythm & Night Material ================= */}
            {spread === 2 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter II · Seasons</span>
                  <div className="aj-recap__bars-wrap">
                    <h2 className="aj-recap__section-title">Your year by month</h2>
                    <p className="aj-recap__month-readout" aria-live="polite">
                      {monthReadout}
                    </p>
                    <div className="aj-recap__bars" role="group" aria-label="Monthly journal page counts">
                      {monthlyCounts.map((count, idx) => {
                        const pct = count === 0 ? 6 : Math.max(10, Math.round((count / maxMonth) * 100));
                        const isPeak = !isEmptyYear && count > 0 && count === maxMonth;
                        const isActive = hoveredMonthIdx === idx;
                        return (
                          <button
                            type="button"
                            className={`aj-recap__bar-col ${isActive ? "is-hovered" : ""}`}
                            key={idx}
                            title={`${MONTH_NAMES[idx]}: ${count} pages`}
                            aria-label={`${MONTH_NAMES[idx]}: ${count} ${count === 1 ? "page" : "pages"} written`}
                            onMouseEnter={() => setHoveredMonthIdx(idx)}
                            onMouseLeave={() => setHoveredMonthIdx(null)}
                            onFocus={() => setHoveredMonthIdx(idx)}
                            onBlur={() => setHoveredMonthIdx(null)}
                          >
                            <div
                              className={`aj-recap__bar ${isPeak ? "aj-recap__bar--peak" : ""}`}
                              style={{
                                "--bar-h": `${pct}%`,
                                "--bar-delay": `${idx * 45}ms`,
                              }}
                            />
                            <span className="aj-recap__bar-label">{MONTHS[idx]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">03</span>
                    <span className="aj-recap__page-num">12 months</span>
                  </div>
                </div>

                <div className="aj-recap__page aj-recap__page--right">
                  <span className="aj-recap__page-kicker">Favorite Hour</span>
                  <div className="aj-recap__night-wrap">
                    <div className="aj-recap__night-card">
                      <svg
                        viewBox="0 0 360 88"
                        width="100%"
                        height="74"
                        className="aj-recap__night-sky"
                        aria-hidden="true"
                      >
                        <circle cx="48" cy="30" r="1.9" fill="#fae29c" className="aj-recap__twinkle-star" style={{ "--twinkle-delay": "0s" }} />
                        <circle cx="96" cy="18" r="1.4" fill="#fff7dc" className="aj-recap__twinkle-star" style={{ "--twinkle-delay": "0.6s" }} />
                        <circle cx="152" cy="24" r="1.2" fill="#fae29c" className="aj-recap__twinkle-star" style={{ "--twinkle-delay": "1.2s" }} />
                        <circle cx="268" cy="22" r="2.1" fill="#fae29c" className="aj-recap__twinkle-star" style={{ "--twinkle-delay": "0.4s" }} />
                        <circle cx="312" cy="40" r="1.5" fill="#fff7dc" className="aj-recap__twinkle-star" style={{ "--twinkle-delay": "0.9s" }} />
                        <path
                          d="M46 72 A134 134 0 0 1 314 72"
                          fill="none"
                          stroke="rgba(255, 244, 209, 0.28)"
                          strokeWidth="1.6"
                          strokeDasharray="4 5"
                        />
                        <g transform="translate(244, 36)">
                          <circle r="17" fill="rgba(243, 210, 132, 0.24)" className="aj-recap__moon-halo" />
                          <path d="M4 -8 A9 9 0 1 0 4 8 A7 7 0 1 1 4 -8 Z" fill="#f7d57e" />
                        </g>
                      </svg>
                      <div className="aj-recap__night-time">
                        {isEmptyYear ? "—" : recap.peakHourLabel}
                      </div>
                      <p className="aj-recap__night-caption">
                        {isEmptyYear ? "Your quiet hour will appear here" : recap.peakWindowLabel}
                      </p>
                      <div className="aj-recap__rhythm-strip">
                        {dayRhythm.map((slot) => (
                          <div
                            key={slot.label}
                            className={`aj-recap__rhythm-tile ${
                              !isEmptyYear && slot.isPrimary ? "is-primary" : ""
                            }`}
                          >
                            <span className="aj-recap__rhythm-label">{slot.label}</span>
                            <span className="aj-recap__rhythm-pct">{slot.percent}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="aj-recap__night-lumi" aria-hidden="true">
                      <svg className="aj-recap__night-steam" viewBox="0 0 40 32" width="38" height="30">
                        <path
                          d="M14 28 Q10 19 15 12 Q18 7 14 2"
                          fill="none"
                          stroke="#d5c6b3"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="aj-recap__steam-wisp aj-recap__steam-wisp--1"
                        />
                        <path
                          d="M25 28 Q29 18 24 11 Q21 6 25 2"
                          fill="none"
                          stroke="#d5c6b3"
                          strokeWidth="2"
                          strokeLinecap="round"
                          className="aj-recap__steam-wisp aj-recap__steam-wisp--2"
                        />
                      </svg>
                      <LumiRecapSvg variant="tea" size={94} reducedMotion={isReduced} ariaLabel="Cozy Tea Lumi" />
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">Quiet hour</span>
                    <span className="aj-recap__page-num">04</span>
                  </div>
                </div>
              </>
            )}

            {/* ================= SPREAD 3: Real Categories & Groq Writer Portrait ================= */}
            {spread === 3 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter III · Themes</span>
                  <div className="aj-recap__themes-wrap">
                    <div className="aj-recap__donut-head">
                      <svg viewBox="0 0 140 140" width="124" height="124" className="aj-recap__donut" aria-hidden="true">
                        <circle cx="70" cy="70" r={DONUT_RADIUS} fill="none" stroke="#ece4d3" strokeWidth="18" />
                        {donutSegments.map((seg) => {
                          const isHi = hoveredCategoryId === seg.id;
                          return (
                            <circle
                              key={seg.id}
                              cx="70"
                              cy="70"
                              r={DONUT_RADIUS}
                              fill="none"
                              stroke={seg.color}
                              strokeWidth={isHi ? 22 : 18}
                              strokeDasharray={seg.dashArray}
                              strokeDashoffset={seg.dashOffset}
                              transform="rotate(-90 70 70)"
                              className={`aj-recap__donut-seg ${isHi ? "is-highlighted" : ""}`}
                              tabIndex={0}
                              aria-label={`${seg.name}: ${seg.percent}% (${seg.count} entries)`}
                              onMouseEnter={() => setHoveredCategoryId(seg.id)}
                              onMouseLeave={() => setHoveredCategoryId(null)}
                              onFocus={() => setHoveredCategoryId(seg.id)}
                              onBlur={() => setHoveredCategoryId(null)}
                            />
                          );
                        })}
                        <text x="70" y="67" textAnchor="middle" className="aj-recap__donut-total">
                          {activeCategory ? `${activeCategory.percent}%` : recap.totalPages}
                        </text>
                        <text x="70" y="83" textAnchor="middle" className="aj-recap__donut-label">
                          {activeCategory ? activeCategory.name.toUpperCase() : "ENTRIES"}
                        </text>
                      </svg>
                      <div>
                        <h2 className="aj-recap__section-title">Your {recap.year} themes</h2>
                        <p className="aj-recap__themes-sub">
                          {isEmptyYear
                            ? "Your journal categories will gather here once you write."
                            : "Hover or focus a theme to inspect your distribution."}
                        </p>
                      </div>
                    </div>

                    <div className="aj-recap__cat-list">
                      {categories.map((cat) => {
                        const isHi = hoveredCategoryId === cat.id;
                        return (
                          <div
                            key={cat.id}
                            tabIndex={0}
                            role="button"
                            className={`aj-recap__cat-row ${isHi ? "is-highlighted" : ""}`}
                            onMouseEnter={() => setHoveredCategoryId(cat.id)}
                            onMouseLeave={() => setHoveredCategoryId(null)}
                            onFocus={() => setHoveredCategoryId(cat.id)}
                            onBlur={() => setHoveredCategoryId(null)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setHoveredCategoryId((prev) => (prev === cat.id ? null : cat.id));
                              }
                            }}
                          >
                            <div className="aj-recap__cat-row-head">
                              <span className="aj-recap__cat-name">
                                <span
                                  className="aj-recap__cat-dot"
                                  style={{ backgroundColor: cat.color }}
                                  aria-hidden="true"
                                />
                                {cat.name}
                              </span>
                              <span className="aj-recap__cat-meta">
                                <span className="aj-recap__cat-count">
                                  {cat.count} {cat.count === 1 ? "entry" : "entries"}
                                </span>
                                <span className="aj-recap__cat-pill" style={{ color: cat.color }}>
                                  {cat.percent}%
                                </span>
                              </span>
                            </div>
                            <div className="aj-recap__cat-track">
                              <div
                                className="aj-recap__cat-fill"
                                style={{ width: `${cat.percent}%`, backgroundColor: cat.color }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">05</span>
                    <span className="aj-recap__page-num">Journal themes</span>
                  </div>
                </div>

                <div className="aj-recap__page aj-recap__page--right">
                  <span className="aj-recap__page-kicker">Lumi&apos;s Portrait</span>
                  <div className="aj-recap__portrait-wrap">
                    <div className="aj-recap__portrait-card">
                      <div className="aj-recap__portrait-head">
                        <span className="aj-recap__portrait-kicker">{recap.year} WRITER PORTRAIT</span>
                        <div className="aj-recap__portrait-lumi" aria-hidden="true">
                          <LumiRecapSvg variant="lantern" size={72} reducedMotion={isReduced} ariaLabel="Lantern Lumi" />
                        </div>
                      </div>
                      <h3 className="aj-recap__portrait-title">{activePersona.title}</h3>
                      <p className="aj-recap__portrait-desc">{activePersona.description}</p>
                      <div className="aj-recap__portrait-chip">
                        {dominantCategoryMeta
                          ? `Led by ${dominantCategoryMeta.name} (${dominantCategoryMeta.percent}%)`
                          : `Awaiting your ${recap.year} entries`}
                      </div>

                      {!isEmptyYear && (
                        <div className="aj-recap__portrait-ai">
                          {activePersona.source === "groq" ? (
                            <div className="aj-recap__portrait-ai-row">
                              <span className="aj-recap__portrait-ai-badge">
                                Crafted from your category rhythm
                              </span>
                              <button
                                type="button"
                                className="aj-recap__btn-ghost aj-recap__btn-ghost--sm"
                                disabled={personaLoading}
                                onClick={() => handlePersonalizePersona(true)}
                              >
                                {personaLoading ? "Refreshing…" : "Refresh"}
                              </button>
                            </div>
                          ) : (
                            <div className="aj-recap__portrait-ai-optin">
                              <button
                                type="button"
                                className="aj-recap__btn-ai"
                                disabled={personaLoading}
                                onClick={() => handlePersonalizePersona(false)}
                              >
                                {personaLoading ? "Crafting portrait…" : "Personalize with Lumi AI"}
                              </button>
                              <p className="aj-recap__portrait-privacy">
                                Sends only aggregate category % — never journal text
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">Reflection</span>
                    <span className="aj-recap__page-num">06</span>
                  </div>
                </div>
              </>
            )}

            {/* ================= SPREAD 4: Sunburst Seal & Storybook Invitation ================= */}
            {spread === 4 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter IV · Seal</span>
                  <div className="aj-recap__scratch-intro">
                    <h2 className="aj-recap__section-title">Your {recap.year} seal</h2>
                    <p className="aj-recap__scratch-sub">
                      Scratch the gold foil on the right to uncover your journaling seal, then continue into your living storybook.
                    </p>
                    <div className="aj-recap__scratch-actions">
                      {!sealRevealed ? (
                        <button
                          type="button"
                          className="aj-recap__btn-ghost"
                          onClick={() => setSealRevealed(true)}
                        >
                          Quick reveal
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="aj-recap__btn-ghost"
                          onClick={() => setSealRevealed(false)}
                        >
                          Scratch again
                        </button>
                      )}
                    </div>

                    <div className="aj-recap__invite-card">
                      <div className="aj-recap__invite-lumi" aria-hidden="true">
                        <LumiRecapSvg variant="star" size={74} reducedMotion={isReduced} ariaLabel="Star Lumi" />
                      </div>
                      <div className="aj-recap__invite-body">
                        <p className="aj-recap__invite-quote">
                          “I gathered your {recap.totalPages}{" "}
                          {recap.totalPages === 1 ? "page" : "pages"} from {recap.year} into a living trail. Ready to name your book?”
                        </p>
                        {startStorybook && (
                          <button
                            type="button"
                            className="aj-recap__invite-cta"
                            onClick={startStorybook}
                          >
                            Name Your Storybook →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">07</span>
                    <span className="aj-recap__page-num">Finis</span>
                  </div>
                </div>

                <div className="aj-recap__page aj-recap__page--right">
                  <span className="aj-recap__page-kicker">Gold Foil</span>
                  <div className="aj-recap__scratch-card">
                    <svg
                      viewBox="0 0 220 220"
                      width="220"
                      height="220"
                      className="aj-recap__seal-sunburst"
                      aria-hidden="true"
                    >
                      <g transform="translate(110,110)" stroke="#d5a349" strokeWidth="2" strokeLinecap="round">
                        {Array.from({ length: 12 }, (_, idx) => (
                          <line
                            key={idx}
                            x1="0"
                            y1="-72"
                            x2="0"
                            y2="-96"
                            transform={`rotate(${idx * 30})`}
                          />
                        ))}
                      </g>
                    </svg>
                    <div className="aj-recap__archetype-badge" aria-hidden="true">
                      <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
                        <path
                          d="M12 3v3M8 7h8l1.5 9.5a2 2 0 0 1-2 2.3h-7a2 2 0 0 1-2-2.3L8 7Z"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M12 11c1.3 1.5 1.3 3.2 0 4.2-1.3-1-1.3-2.7 0-4.2Z"
                          fill="#c99238"
                        />
                      </svg>
                    </div>
                    <span className="aj-recap__archetype-kicker">{recap.year} Seal</span>
                    <h3 className="aj-recap__archetype-title">{recap.archetypeTitle}</h3>
                    <p className="aj-recap__archetype-line">{recap.archetypeLine}</p>

                    <ScratchFoil
                      revealed={sealRevealed}
                      onReveal={() => setSealRevealed(true)}
                      reducedMotion={isReduced}
                    />
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">See you in {recap.year + 1}</span>
                    <span className="aj-recap__page-num">08</span>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </main>

      <nav className="aj-recap__nav" aria-label="Recap page navigation">
        <button
          type="button"
          className="aj-recap__nav-btn"
          disabled={spread === 0}
          onClick={() => setSpread((s) => Math.max(0, s - 1))}
          aria-label="Previous spread"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <div className="aj-recap__dots">
          {[0, 1, 2, 3, 4].map((idx) => (
            <button
              key={idx}
              type="button"
              className={`aj-recap__dot ${spread === idx ? "aj-recap__dot--active" : ""}`}
              onClick={() => setSpread(idx)}
              aria-label={idx === 0 ? "Book cover" : `Spread ${idx}`}
              aria-current={spread === idx ? "page" : undefined}
            />
          ))}
        </div>

        <button
          type="button"
          className="aj-recap__nav-btn"
          disabled={spread === totalSpreads}
          onClick={() => setSpread((s) => Math.min(totalSpreads, s + 1))}
          aria-label="Next spread"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </nav>
    </div>
  );
}
