import React, { useEffect, useMemo, useRef, useState } from "react";
import LumiMascot from "../../components/lumi/LumiMascot.jsx";
import { apiPng } from "../../lib/api.js";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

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
  illustrations: [
    { id: "1", src: "/recap/coffee.webp", caption: "Rainy café", date: "Mar 14" },
    { id: "2", src: "/recap/desk.webp", caption: "Late pages", date: "Jun 02" },
    { id: "3", src: "/recap/park.webp", caption: "Quiet bench", date: "Sep 19" },
    { id: "4", src: "/recap/street.webp", caption: "Lantern walk", date: "Nov 28" },
  ],
  archetypeTitle: "The Lantern Keeper",
  archetypeLine: "You returned after dark to turn ordinary days into quiet pages.",
};

const POLAROID_LAYOUT = [
  { top: "14%", left: "10%", rot: "-7deg", z: 2 },
  { top: "8%", left: "46%", rot: "5deg", z: 3 },
  { top: "44%", left: "14%", rot: "4deg", z: 4 },
  { top: "42%", left: "48%", rot: "-5deg", z: 5 },
];

const SPREAD_LUMI_POSES = {
  0: "recap",
  1: "streak",
  2: "cozy-tea",
  3: "reading",
  4: "recap",
};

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
    const ctx = canvas.getContext("2d");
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
 * @param {() => void} [props.onClose]
 */
export default function AnnualRecapBook({
  data,
  reducedMotion = false,
  onClose,
}) {
  const recap = useMemo(() => ({ ...DEFAULT_RECAP_DATA, ...(data || {}) }), [data]);
  const isReduced = usePrefersReducedMotion(reducedMotion);

  // 0 = closed cover, 1..4 = open spreads
  const [spread, setSpread] = useState(0);
  const [displayPages, setDisplayPages] = useState(isReduced ? recap.totalPages : 0);
  const [activePolaroid, setActivePolaroid] = useState(null);
  const [sealRevealed, setSealRevealed] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [privateBlobUrls, setPrivateBlobUrls] = useState({});
  const prevSpreadRef = useRef(0);

  const totalSpreads = 4;
  const illustrations = Array.isArray(recap.illustrations) ? recap.illustrations : [];

  // Trigger 3D page-flip hop for Lumi on spread transitions
  useEffect(() => {
    if (prevSpreadRef.current === spread) return;
    prevSpreadRef.current = spread;
    if (isReduced) {
      setIsFlipping(false);
      return;
    }
    setIsFlipping(true);
    const timer = setTimeout(() => setIsFlipping(false), 540);
    return () => clearTimeout(timer);
  }, [spread, isReduced]);

  // Load private /api/entries/* pixel-art PNGs via authenticated apiPng into blob: URLs
  useEffect(() => {
    const privateItems = illustrations
      .slice(0, 4)
      .filter((item) => typeof item?.src === "string" && item.src.startsWith("/api/entries/"));

    if (privateItems.length === 0) {
      setPrivateBlobUrls({});
      return;
    }

    const controller = new AbortController();
    const createdUrls = [];
    let cancelled = false;

    Promise.all(
      privateItems.map(async (item) => {
        try {
          const blob = await apiPng(item.src, { signal: controller.signal });
          if (cancelled) return null;
          const objectUrl = URL.createObjectURL(blob);
          createdUrls.push(objectUrl);
          return [item.src, objectUrl];
        } catch {
          return null;
        }
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next = {};
      pairs.forEach((pair) => {
        if (pair) next[pair[0]] = pair[1];
      });
      setPrivateBlobUrls(next);
    });

    return () => {
      cancelled = true;
      controller.abort();
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [illustrations]);

  // Keyboard arrow navigation
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e) => {
      if (e.key === "ArrowRight" || e.key === " ") {
        if (spread < totalSpreads) {
          e.preventDefault();
          setSpread((s) => Math.min(totalSpreads, s + 1));
        }
      } else if (e.key === "ArrowLeft") {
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

  const maxMonth = Math.max(1, ...(recap.monthlyCounts || [1]));
  const leftStackPx = spread === 0 ? 0 : 4 + spread * 3;
  const rightStackPx = spread === 0 ? 0 : 4 + (totalSpreads - spread) * 3;
  const lumiPose = SPREAD_LUMI_POSES[spread] || "recap";

  const renderLumiHost = (hostVariant) => (
    <div
      className={`aj-recap__lumi-host aj-recap__lumi-host--${hostVariant} ${
        isFlipping ? "is-flipping" : ""
      } ${spread === 4 && sealRevealed ? "is-cheering" : ""}`}
      aria-hidden="true"
    >
      <LumiMascot
        pose={lumiPose}
        size={spread === 0 ? 132 : 112}
        assetBasePath="/lumi"
        className="aj-recap__lumi-mascot"
        ariaLabel="Lumi companion"
      />
    </div>
  );

  return (
    <div className={`aj-recap ${isReduced ? "aj-recap--reduced-motion" : ""}`}>
      <header className="aj-recap__topbar">
        <div className="aj-recap__brand">
          <span className="aj-recap__brand-dot" aria-hidden="true" />
          <span>AuraJournal · {recap.year}</span>
        </div>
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

            {renderLumiHost(`spread-${spread}`)}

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

            {/* ================= SPREAD 2: Monthly Rhythm & Peak Hour ================= */}
            {spread === 2 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter II · Seasons</span>
                  <div className="aj-recap__bars-wrap">
                    <h2 className="aj-recap__section-title">Your year by month</h2>
                    <div className="aj-recap__bars" role="img" aria-label="Monthly journal page counts">
                      {(recap.monthlyCounts || []).slice(0, 12).map((count, idx) => {
                        const pct = Math.max(8, Math.round((count / maxMonth) * 100));
                        const isPeak = count === maxMonth;
                        return (
                          <div className="aj-recap__bar-col" key={idx} title={`${MONTHS[idx]}: ${count} pages`}>
                            <div
                              className={`aj-recap__bar ${isPeak ? "aj-recap__bar--peak" : ""}`}
                              style={{
                                "--bar-h": `${pct}%`,
                                "--bar-delay": `${idx * 45}ms`,
                              }}
                            />
                            <span className="aj-recap__bar-label">{MONTHS[idx]}</span>
                          </div>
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
                  <div className="aj-recap__rhythm-right">
                    <div className="aj-recap__moon-arc">
                      <svg width="220" height="82" viewBox="0 0 220 82" fill="none" aria-hidden="true">
                        <path
                          d="M16 72 A94 94 0 0 1 204 72"
                          stroke="rgba(44,38,32,0.16)"
                          strokeWidth="2"
                          strokeDasharray="4 6"
                        />
                        <circle cx="174" cy="28" r="14" fill="#e7be6a" opacity="0.28" />
                        <path
                          d="M178 20 A9 9 0 1 0 182 35 A7 7 0 1 1 178 20 Z"
                          fill="#c99238"
                        />
                      </svg>
                      <div className="aj-recap__moon-time">{recap.peakHourLabel}</div>
                      <div className="aj-recap__moon-caption">{recap.peakWindowLabel}</div>
                    </div>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">Quiet hour</span>
                    <span className="aj-recap__page-num">04</span>
                  </div>
                </div>
              </>
            )}

            {/* ================= SPREAD 3: Pixel-Art Keepsakes ================= */}
            {spread === 3 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter III · Keepsakes</span>
                  <div className="aj-recap__polaroid-intro">
                    <div className="aj-recap__polaroid-count">
                      {illustrations.length}
                    </div>
                    <h2 className="aj-recap__section-title">Moments kept in pixel art</h2>
                    <p className="aj-recap__polaroid-hint">
                      {illustrations.length > 0
                        ? "Click any print on the right to bring it forward."
                        : "Your quiet pages stand on their own this year."}
                    </p>
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">05</span>
                    <span className="aj-recap__page-num">Private gallery</span>
                  </div>
                </div>

                <div className="aj-recap__page aj-recap__page--right">
                  <span className="aj-recap__page-kicker">
                    {illustrations.length > 0 ? "Tap to inspect" : "Quiet archive"}
                  </span>
                  <div
                    className="aj-recap__polaroid-stage"
                    onClick={() => setActivePolaroid(null)}
                  >
                    {illustrations.length === 0 ? (
                      <div className="aj-recap__empty-keepsakes">
                        <p className="aj-recap__empty-keepsakes-title">No pixel keepsakes yet</p>
                        <p className="aj-recap__empty-keepsakes-sub">
                          Generate pixel art on any journal entry and your favorite prints will gather here.
                        </p>
                      </div>
                    ) : (
                      illustrations.slice(0, 4).map((item, idx) => {
                        const pos = POLAROID_LAYOUT[idx] || POLAROID_LAYOUT[0];
                        const isActive = activePolaroid === item.id;
                        const isPrivate =
                          typeof item.src === "string" && item.src.startsWith("/api/entries/");
                        const resolvedSrc = isPrivate ? privateBlobUrls[item.src] : item.src;

                        return (
                          <div
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            className={`aj-recap__polaroid ${
                              isActive ? "aj-recap__polaroid--active" : ""
                            }`}
                            style={{
                              top: pos.top,
                              left: pos.left,
                              zIndex: pos.z,
                              transform: `rotate(${pos.rot})`,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActivePolaroid(isActive ? null : item.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                setActivePolaroid(isActive ? null : item.id);
                              }
                            }}
                          >
                            {resolvedSrc ? (
                              <img
                                src={resolvedSrc}
                                alt={item.caption}
                                className="aj-recap__polaroid-img"
                                draggable={false}
                              />
                            ) : (
                              <div
                                className="aj-recap__polaroid-img aj-recap__polaroid-img--loading"
                                aria-label={item.caption}
                              />
                            )}
                            <div className="aj-recap__polaroid-cap">
                              <span>{item.caption}</span>
                              <span className="aj-recap__polaroid-date">{item.date}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">
                      {illustrations.length > 0 ? "Click again to set down" : "Words first"}
                    </span>
                    <span className="aj-recap__page-num">06</span>
                  </div>
                </div>
              </>
            )}

            {/* ================= SPREAD 4: Gold-Foil Seal ================= */}
            {spread === 4 && (
              <>
                <div className="aj-recap__page aj-recap__page--left">
                  <span className="aj-recap__page-kicker">Chapter IV · Seal</span>
                  <div className="aj-recap__scratch-intro">
                    <h2 className="aj-recap__section-title">Your {recap.year} title</h2>
                    <p className="aj-recap__scratch-sub">
                      Scratch the gold foil on the right to uncover your journaling seal.
                    </p>
                    <div className="aj-recap__scratch-actions">
                      {!sealRevealed ? (
                        <button
                          type="button"
                          className="aj-recap__btn-ghost"
                          onClick={() => setSealRevealed(true)}
                        >
                          Reveal instantly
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
                  </div>
                  <div className="aj-recap__page-footer">
                    <span className="aj-recap__page-num">07</span>
                    <span className="aj-recap__page-num">Finis</span>
                  </div>
                </div>

                <div className="aj-recap__page aj-recap__page--right">
                  <span className="aj-recap__page-kicker">Gold Foil</span>
                  <div className="aj-recap__scratch-card">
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
