import React, { useEffect, useRef, useState } from "react";
import StreakLumiMascot from "./StreakLumiMascot.jsx";
import { getStreakTier } from "./streakTiers.js";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

const PARTICLE_EXTRA_COLORS = {
  fireflies: ["#fff5d6", "#ffd39b"],
  embers: ["#ff5400", "#fff3b0", "#ff6b1a"],
  spiral: ["#d90429", "#fff3b0", "#fb8500"],
  plasma: ["#e0f2fe", "#7dd3fc", "#fef08a"],
  phoenix: ["#ffffff", "#fb923c", "#c084fc"],
};

function scheduleTone(ctx, freq, startOffset, duration, type = "triangle", peakGain = 0.14) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const start = ctx.currentTime + startOffset;
  gain.gain.setValueAtTime(0.001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.04);
}

function playTierChime(tier) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = tier?.chimeNotes?.length ? tier.chimeNotes : [523.25, 659.25, 783.99, 1046.5];
    const step = tier?.id === "legend" ? 0.08 : 0.09;

    notes.forEach((freq, idx) => {
      const isLast = idx === notes.length - 1;
      const startOffset = 0.04 + idx * step;
      const duration = isLast ? 0.48 : 0.16;
      scheduleTone(ctx, freq, startOffset, duration, "triangle", isLast ? 0.16 : 0.13);

      // Multi-voice harmonic fanfare for Legendary phoenix milestone
      if (tier?.particleStyle === "phoenix" && idx >= notes.length - 3) {
        scheduleTone(ctx, freq * 0.5, startOffset + 0.01, duration + 0.08, "sine", 0.08);
      }
    });
  } catch {
    // AudioContext blocked or unsupported
  }
}

function createTierParticles(cx, cy, tier) {
  const style = tier.particleStyle || "embers";
  const count = tier.particleCount || 64;
  const colors = [
    tier.accentColor,
    tier.secondaryColor,
    ...(PARTICLE_EXTRA_COLORS[style] || PARTICLE_EXTRA_COLORS.embers),
  ];

  return Array.from({ length: count }, (_, i) => {
    const ang =
      style === "spiral"
        ? (i / count) * Math.PI * 6
        : Math.random() * Math.PI * 2;
    const baseSpeed =
      style === "fireflies"
        ? 1.1 + Math.random() * 3.4
        : style === "plasma"
        ? 3.8 + Math.random() * 11.5
        : style === "phoenix"
        ? 3.2 + Math.random() * 10.5
        : 2.5 + Math.random() * 9.5;
    const spreadX = style === "fireflies" ? 180 : 84;
    const spreadY = style === "fireflies" ? 110 : 42;

    return {
      x: cx + (Math.random() - 0.5) * spreadX,
      y: cy + (Math.random() - 0.5) * spreadY,
      vx: Math.cos(ang) * baseSpeed * (style === "phoenix" ? 1.05 : 0.85),
      vy:
        Math.sin(ang) * baseSpeed -
        (style === "fireflies" ? 1.2 : style === "phoenix" ? 5.4 : 4.0),
      r: style === "fireflies" ? 2 + Math.random() * 3.2 : 2.2 + Math.random() * 4.5,
      color: colors[i % colors.length],
      life: 1,
      decay:
        style === "fireflies"
          ? 0.008 + Math.random() * 0.007
          : 0.01 + Math.random() * 0.01,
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
 * Fullscreen fire-ignition streak celebration powered by StreakLumiMascot.
 *
 * @param {Object} props
 * @param {boolean} props.open
 * @param {number} [props.previousStreak=0]
 * @param {number} [props.currentStreak=1]
 * @param {boolean[]} [props.weekDays] - 7 booleans (Mon..Sun) reflecting state AFTER today's save.
 * @param {number} [props.todayIndex] - 0 (Mon) .. 6 (Sun). Defaults to current local weekday.
 * @param {"svg"|"painted"} [props.mascotMode="svg"]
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
  mascotMode = "svg",
  soundEnabled = true,
  soundUrl,
  reducedMotion = false,
  onClose,
}) {
  const tier = getStreakTier(currentStreak);
  const initialReduced = isMotionReduced(reducedMotion);
  const [phase, setPhase] = useState(initialReduced ? "joy" : "sleepy");
  const [showNumber, setShowNumber] = useState(initialReduced);
  const [stampedToday, setStampedToday] = useState(initialReduced);
  const [displayStreak, setDisplayStreak] = useState(initialReduced ? currentStreak : previousStreak);
  const canvasRef = useRef(null);

  const resolvedTodayIdx =
    typeof todayIndex === "number" ? todayIndex : (new Date().getDay() + 6) % 7;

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

    if (isMotionReduced(reducedMotion)) {
      setPhase("joy");
      setShowNumber(true);
      setStampedToday(true);
      setDisplayStreak(currentStreak);
      return;
    }

    setPhase("sleepy");
    setShowNumber(false);
    setStampedToday(false);
    setDisplayStreak(previousStreak);

    let sparkRafId = null;
    let rollRafId = null;

    const t1 = setTimeout(() => {
      setPhase("leap");
      if (soundEnabled) {
        if (soundUrl) {
          new Audio(soundUrl).play().catch(() => playTierChime(activeTier));
        } else {
          playTierChime(activeTier);
        }
      }

      const canvas = canvasRef.current;
      if (canvas && typeof window !== "undefined") {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        const ctx = canvas.getContext("2d");
        const sparks = createTierParticles(canvas.width / 2, canvas.height * 0.42, activeTier);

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
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          });
          if (alive) sparkRafId = requestAnimationFrame(tick);
        };
        sparkRafId = requestAnimationFrame(tick);
      }
    }, 260);

    const t2 = setTimeout(() => {
      setShowNumber(true);
      const startVal = Number.isFinite(previousStreak) ? previousStreak : 0;
      const endVal = Number.isFinite(currentStreak) ? currentStreak : 1;
      if (startVal === endVal) {
        setDisplayStreak(endVal);
        return;
      }
      const duration = 560;
      const startTime = performance.now();
      const roll = (now) => {
        const progress = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayStreak(Math.round(startVal + (endVal - startVal) * eased));
        if (progress < 1) {
          rollRafId = requestAnimationFrame(roll);
        }
      };
      rollRafId = requestAnimationFrame(roll);
    }, 580);

    const t3 = setTimeout(() => {
      setPhase("joy");
      setStampedToday(true);
      setDisplayStreak(currentStreak);
    }, 980);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      if (sparkRafId) cancelAnimationFrame(sparkRafId);
      if (rollRafId) cancelAnimationFrame(rollRafId);
    };
  }, [open, previousStreak, currentStreak, soundEnabled, soundUrl, reducedMotion]);

  if (!open) return null;

  const isIgnited = phase === "leap" || phase === "joy";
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
        <StreakLumiMascot mode={mascotMode} phase={phase} showBurst={isIgnited} tier={tier.id} />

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
