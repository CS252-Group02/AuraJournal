import React, { useEffect, useRef, useState } from "react";
import StreakLumiMascot from "./StreakLumiMascot.jsx";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

function playDefaultChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [
      { f: 523.25, t: 0.04, d: 0.14 },
      { f: 659.25, t: 0.13, d: 0.14 },
      { f: 783.99, t: 0.22, d: 0.18 },
      { f: 1046.5, t: 0.33, d: 0.42 },
    ].forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = n.f;
      const start = ctx.currentTime + n.t;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + n.d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + n.d + 0.04);
    });
  } catch {
    // AudioContext blocked or unsupported
  }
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
          new Audio(soundUrl).play().catch(() => playDefaultChime());
        } else {
          playDefaultChime();
        }
      }

      // Full-viewport rising fire-ember & spark fountain
      const canvas = canvasRef.current;
      if (canvas && typeof window !== "undefined") {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        const ctx = canvas.getContext("2d");
        const cx = canvas.width / 2;
        const cy = canvas.height * 0.42;
        const colors = ["#ff5400", "#ff8a1f", "#ffd166", "#fff3b0", "#ff6b1a"];
        const count = currentStreak >= 30 ? 96 : 64;
        const sparks = Array.from({ length: count }, () => {
          const ang = Math.random() * Math.PI * 2;
          const spd = 2.5 + Math.random() * 9.5;
          return {
            x: cx + (Math.random() - 0.5) * 80,
            y: cy + (Math.random() - 0.5) * 40,
            vx: Math.cos(ang) * spd * 0.85,
            vy: Math.sin(ang) * spd - 4.2,
            r: 2.2 + Math.random() * 4.5,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 1,
            decay: 0.011 + Math.random() * 0.01,
          };
        });
        const tick = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          let alive = false;
          sparks.forEach((p) => {
            if (p.life <= 0) return;
            alive = true;
            p.x += p.vx;
            p.y += p.vy;
            p.vy -= 0.04; // warm embers rise slightly
            p.vx *= 0.985;
            p.life -= p.decay;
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
      className={`aj-streak-overlay aj-streak-fullscreen ${isIgnited ? "is-ignited" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Streak celebration"
    >
      <div className="aj-streak-bloom" aria-hidden="true" />
      <canvas ref={canvasRef} className="aj-streak-sparks" />

      <div className="aj-streak-hero">
        <StreakLumiMascot mode={mascotMode} phase={phase} showBurst={isIgnited} />

        <div className={`aj-streak-num-wrap ${showNumber ? "is-visible" : ""}`}>
          <p className="aj-streak-number">{displayStreak}</p>
          <p className="aj-streak-label">day streak!</p>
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
