import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import StreakFlameHero from "./StreakFlameHero.jsx";
import { playStreakSound } from "./streakSound.js";
import { getStreakTier } from "./streakTiers.js";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

const PARTICLE_EXTRA_COLORS = {
  fireflies: ["#fff5d6", "#ffd39b"],
  embers: ["#ff5400", "#fff3b0", "#ff6b1a"],
  spiral: ["#d90429", "#fff3b0", "#fb8500"],
  plasma: ["#e0f2fe", "#7dd3fc", "#fef08a"],
  phoenix: ["#ffffff", "#fb923c", "#c084fc"],
};

const LIGHT_TIER_PARTICLE_COLORS = {
  spark: ["#c2410c", "#b45309"],
  kindle: ["#c2410c", "#9a3412"],
  blaze: ["#dc2626", "#9f1239"],
  supernova: ["#0369a1", "#7e22ce"],
  legend: ["#be123c", "#9333ea"],
};

const LIGHT_PARTICLE_EXTRA_COLORS = {
  fireflies: ["#d97706", "#b45309"],
  embers: ["#dc2626", "#9a3412", "#c2410c"],
  spiral: ["#9f1239", "#b91c1c", "#c2410c"],
  plasma: ["#0369a1", "#2563eb", "#7c3aed"],
  phoenix: ["#be123c", "#ea580c", "#7e22ce"],
};

function createTierParticles(cx, cy, tier) {
  const style = tier.particleStyle || "embers";
  const count = tier.particleCount || 64;
  const isDark = typeof document !== "undefined" && document.documentElement?.dataset?.theme === "dark";
  const tierColors = !isDark && LIGHT_TIER_PARTICLE_COLORS[tier.id]
    ? LIGHT_TIER_PARTICLE_COLORS[tier.id]
    : [tier.accentColor, tier.secondaryColor];
  const extraColors = isDark
    ? PARTICLE_EXTRA_COLORS[style] || PARTICLE_EXTRA_COLORS.embers
    : LIGHT_PARTICLE_EXTRA_COLORS[style] || LIGHT_PARTICLE_EXTRA_COLORS.embers;
  const colors = [
    ...tierColors,
    ...extraColors,
  ];

  return Array.from({ length: count }, (_, i) => {
    const ang =
      style === "spiral"
        ? (i / count) * Math.PI * 6
        : Math.random() * Math.PI * 2;
    const baseSpeed =
      style === "fireflies"
        ? 1.4 + Math.random() * 4.2
        : style === "plasma"
        ? 4.0 + Math.random() * 11.5
        : style === "phoenix"
        ? 3.4 + Math.random() * 10.5
        : 2.8 + Math.random() * 9.5;
    const spreadX = style === "fireflies" ? 160 : 80;
    const spreadY = style === "fireflies" ? 100 : 40;

    return {
      x: cx + (Math.random() - 0.5) * spreadX,
      y: cy + (Math.random() - 0.5) * spreadY,
      vx: Math.cos(ang) * baseSpeed * (style === "phoenix" ? 1.05 : 0.88),
      vy:
        Math.sin(ang) * baseSpeed -
        (style === "fireflies" ? 1.4 : style === "phoenix" ? 5.2 : 3.8),
      r: style === "fireflies" ? 2.2 + Math.random() * 3.2 : 2.5 + Math.random() * 4.2,
      color: colors[i % colors.length],
      shape: i % 3 === 0 ? "diamond" : "circle",
      rotation: Math.random() * Math.PI,
      life: 1,
      decay:
        style === "fireflies"
          ? 0.009 + Math.random() * 0.007
          : 0.011 + Math.random() * 0.01,
      phase: Math.random() * Math.PI * 2,
      swirl: (i % 2 === 0 ? 1 : -1) * (0.04 + Math.random() * 0.04),
    };
  });
}

function stepParticle(p, style) {
  if (style === "spiral") {
    const nx = p.vx * Math.cos(p.swirl) - p.vy * Math.sin(p.swirl);
    const ny = p.vx * Math.sin(p.swirl) + p.vy * Math.cos(p.swirl);
    p.vx = nx;
    p.vy = ny - 0.045;
  } else if (style === "fireflies") {
    p.phase += 0.12;
    p.vx += Math.sin(p.phase) * 0.06;
    p.vy -= 0.02;
  } else if (style === "plasma") {
    p.vy -= 0.025;
    p.vx *= 0.992;
  } else if (style === "phoenix") {
    p.vy += 0.035;
    p.vx *= 0.988;
  } else {
    p.vy -= 0.04;
    p.vx *= 0.985;
  }
  p.x += p.vx;
  p.y += p.vy;
  p.rotation += 0.08;
  p.life -= p.decay;
}

function isMotionReduced(propReducedMotion) {
  if (propReducedMotion) return true;
  if (typeof document !== "undefined" && document.documentElement?.dataset?.motion === "reduced") {
    return true;
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  return false;
}

/**
 * Fullscreen Duolingo-inspired fire-ignition streak celebration.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {number} [props.previousStreak=0]
 * @param {number} [props.currentStreak=1]
 * @param {boolean[]} [props.weekDays] - 7 booleans (Mon..Sun) reflecting state AFTER today's save.
 * @param {number} [props.todayIndex] - 0 (Mon) .. 6 (Sun). Defaults to current local weekday.
 * @param {"svg"|"painted"} [props.mascotMode] - Deprecated, kept for backwards call-site compatibility.
 * @param {boolean} [props.soundEnabled=true]
 * @param {string} [props.soundUrl]
 * @param {boolean} [props.reducedMotion=false]
 * @param {() => void} props.onClose
 */
export default function StreakCelebrationModal({
  open,
  previousStreak = 0,
  currentStreak = 1,
  weekDays = [true, true, true, true, true, true, true],
  todayIndex,
  mascotMode: _ignoredMascotMode,
  soundEnabled = true,
  soundUrl,
  reducedMotion = false,
  onClose,
}) {
  const tier = getStreakTier(currentStreak);
  const isReduced = isMotionReduced(reducedMotion);
  const [phase, setPhase] = useState(isReduced ? "joy" : "ignite");
  const [showNumber, setShowNumber] = useState(true);
  const [stampedToday, setStampedToday] = useState(isReduced);
  const [displayStreak, setDisplayStreak] = useState(isReduced ? currentStreak : previousStreak);
  const canvasRef = useRef(null);

  const resolvedTodayIdx =
    typeof todayIndex === "number" ? todayIndex : (new Date().getDay() + 6) % 7;

  // Reset visual animation state synchronously before paint on open/close
  // so replaying the modal never flashes the previous stamped/final state for 1 frame.
  useLayoutEffect(() => {
    const startVal = Number.isFinite(previousStreak) ? previousStreak : 0;
    const endVal = Number.isFinite(currentStreak) ? currentStreak : 1;
    if (isMotionReduced(reducedMotion)) {
      setPhase("joy");
      setShowNumber(true);
      setStampedToday(true);
      setDisplayStreak(endVal);
      return;
    }
    setPhase("ignite");
    setShowNumber(true);
    setStampedToday(false);
    setDisplayStreak(startVal);
  }, [open, previousStreak, currentStreak, reducedMotion]);

  // Escape key closes the fullscreen celebration
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;

    const activeTier = getStreakTier(currentStreak);
    const soundCtrl = playStreakSound({
      tier: activeTier,
      soundEnabled,
      soundUrl,
    });

    if (isMotionReduced(reducedMotion)) {
      setPhase("joy");
      setShowNumber(true);
      setStampedToday(true);
      setDisplayStreak(currentStreak);
      return () => {
        soundCtrl?.stop?.();
      };
    }

    setPhase("ignite");
    setShowNumber(true);
    setStampedToday(false);

    const startVal = Number.isFinite(previousStreak) ? previousStreak : 0;
    const endVal = Number.isFinite(currentStreak) ? currentStreak : 1;
    setDisplayStreak(startVal);

    let sparkRafId = null;
    let rollRafId = null;

    // Immediate canvas sparks at t = 0ms
    const canvas = canvasRef.current;
    if (canvas && typeof window !== "undefined") {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const sparks = createTierParticles(canvas.width / 2, canvas.height * 0.38, activeTier);
        const tick = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          let alive = false;
          sparks.forEach((p) => {
            if (p.life <= 0) return;
            alive = true;
            stepParticle(p, activeTier.particleStyle);
            ctx.save();
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            if (p.shape === "diamond") {
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rotation);
              ctx.beginPath();
              ctx.moveTo(0, -p.r * 1.25);
              ctx.lineTo(p.r * 0.9, 0);
              ctx.lineTo(0, p.r * 1.25);
              ctx.lineTo(-p.r * 0.9, 0);
              ctx.closePath();
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          });
          if (alive) sparkRafId = requestAnimationFrame(tick);
        };
        sparkRafId = requestAnimationFrame(tick);
      }
    }

    // Immediate counter roll-up at t = 0ms over ~380ms
    if (startVal !== endVal && typeof requestAnimationFrame === "function") {
      const duration = 380;
      const startTime = typeof performance !== "undefined" ? performance.now() : Date.now();
      const roll = (now) => {
        const progress = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayStreak(Math.round(startVal + (endVal - startVal) * eased));
        if (progress < 1) {
          rollRafId = requestAnimationFrame(roll);
        } else {
          setDisplayStreak(endVal);
        }
      };
      rollRafId = requestAnimationFrame(roll);
    } else {
      setDisplayStreak(endVal);
    }

    // Stamp today on the weekly pill bar at t = 400ms
    const stampTimer = setTimeout(() => {
      setPhase("joy");
      setStampedToday(true);
      setDisplayStreak(endVal);
    }, 400);

    return () => {
      clearTimeout(stampTimer);
      if (sparkRafId) cancelAnimationFrame(sparkRafId);
      if (rollRafId) cancelAnimationFrame(rollRafId);
      soundCtrl?.stop?.();
    };
  }, [open, previousStreak, currentStreak, soundEnabled, soundUrl, reducedMotion]);

  if (!open) return null;

  const isIgnited = phase === "ignite" || phase === "joy" || phase === "leap";
  const fillPct = stampedToday
    ? (resolvedTodayIdx / 6) * 100
    : Math.max(0, (resolvedTodayIdx - 1) / 6) * 100;

  return (
    <div
      className={`aj-streak-overlay aj-streak-fullscreen aj-streak-tier--${tier.id} ${
        isIgnited ? "is-ignited" : ""
      }`}
      data-streak-tier={tier.id}
      role="dialog"
      aria-modal="true"
      aria-label="Streak celebration"
    >
      <div className="aj-streak-bloom" aria-hidden="true" />
      <canvas ref={canvasRef} className="aj-streak-sparks" />

      <div className="aj-streak-hero">
        <StreakFlameHero
          tier={tier.id}
          phase={phase}
          showBurst={isIgnited}
          reducedMotion={isReduced}
        />

        <div className={`aj-streak-num-wrap ${showNumber ? "is-visible" : ""}`}>
          <span className="aj-streak-badge">{tier.badge}</span>
          <p className="aj-streak-number">{displayStreak}</p>
          <p className="aj-streak-label">day streak!</p>
          <p className="aj-streak-subline">{tier.headline}</p>
        </div>

        <div className="aj-week-box">
          <div className="aj-week-inner">
            <div className="aj-week-track">
              <div className="aj-week-fill" style={{ width: `${fillPct}%` }} />
            </div>
            <div className="aj-week-grid">
              {DAYS.map((day, idx) => {
                const isToday = idx === resolvedTodayIdx;
                const isPastDone = idx < resolvedTodayIdx && Boolean(weekDays[idx]);
                const lit = isPastDone || (isToday && stampedToday);

                return (
                  <div key={idx} className="aj-day-col">
                    <span className={`aj-day-letter ${isToday ? "is-today" : ""}`}>{day}</span>
                    <div
                      className={`aj-day-circle ${
                        isToday && stampedToday ? "is-stamped" : isPastDone ? "is-past" : ""
                      }`}
                    >
                      {lit ? "✓" : "·"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <button type="button" className="aj-streak-btn" onClick={onClose}>
          CONTINUE
        </button>
      </div>
    </div>
  );
}
