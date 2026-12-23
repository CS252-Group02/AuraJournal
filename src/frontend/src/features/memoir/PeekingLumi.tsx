import React, { useId } from "react";

export interface PeekingLumiProps {
  visible: boolean;
  activeChapterRoman: string;
  reducedMotion?: boolean;
  onContinue: () => void;
  onSnooze: () => void;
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

/**
 * 3-Layer Sibling Peeking Lumi:
 * 1. `.lm-peek-back` (z-index: 2) sits behind the hardcover, tilted -22deg outward so
 *    Lumi's ENTIRE face (both eyes, cheeks, smile, and full sage leaf cap) clears the book edge.
 * 2. `.lm-peek-paws` (z-index: 25) sits in front of the left hardcover lip, gripping the book.
 * 3. `.lm-peek-bubble` (z-index: 40) sits completely unclipped above the left corner with pointer tail.
 *
 * Mount as a direct sibling of `.lm-book-frame` inside `.lm-book-outer-anchor`.
 */
export const PeekingLumi: React.FC<PeekingLumiProps> = ({
  visible,
  activeChapterRoman,
  reducedMotion = false,
  onContinue,
  onSnooze,
}) => {
  const rawId = useId().replace(/:/g, "");
  const mochiId = `${rawId}-peek-mochi`;
  const cheekId = `${rawId}-peek-cheek`;
  const capId = `${rawId}-peek-cap`;
  const isReduced = Boolean(reducedMotion || isDomReducedMotion());

  return (
    <>
      {/* Layer 1: Full-Face Tilted Head & Body (behind hardcover z-10) */}
      <div
        className={`lm-peek-back ${visible ? "is-visible" : ""} ${isReduced ? "is-reduced-motion" : ""}`}
        aria-hidden={!visible}
      >
        <svg viewBox="0 0 180 190" width="144" height="152" role="img" aria-label="Lumi peeking from behind the book">
          <defs>
            <radialGradient id={mochiId} cx="44%" cy="34%" r="68%">
              <stop offset="0%" stopColor="#fffdf8" />
              <stop offset="70%" stopColor="#f8efdf" />
              <stop offset="100%" stopColor="#e8d6b8" />
            </radialGradient>
            <radialGradient id={cheekId} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#f1a48a" stopOpacity="0.76" />
              <stop offset="100%" stopColor="#f1a48a" stopOpacity="0" />
            </radialGradient>
            <linearGradient id={capId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#94b99d" />
              <stop offset="100%" stopColor="#527b5f" />
            </linearGradient>
          </defs>
          {/* Tilted outward so 100% of face clears the left book cover */}
          <g className="lm-peek-head-tilt lm-peek-sway">
            <path
              d="M52 86 C48 56 68 42 96 42 C124 42 144 56 140 86 C150 108 152 138 142 158 C132 174 114 178 96 178 C78 178 60 174 50 158 C40 138 42 108 52 86 Z"
              fill={`url(#${mochiId})`}
              stroke="#765c47"
              strokeWidth="3.2"
            />
            <ellipse cx="70" cy="104" rx="11" ry="6.8" fill={`url(#${cheekId})`} />
            <ellipse cx="120" cy="104" rx="11" ry="6.8" fill={`url(#${cheekId})`} />
            <g className="lm-peek-eyes">
              <circle cx="78" cy="94" r="4.5" fill="#4c3a2c" />
              <circle cx="112" cy="94" r="4.5" fill="#4c3a2c" />
              <circle cx="76.7" cy="92.4" r="1.5" fill="#fffdf8" />
              <circle cx="110.7" cy="92.4" r="1.5" fill="#fffdf8" />
            </g>
            <path
              d="M89 103 Q95 109 101 103"
              fill="none"
              stroke="#534031"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {/* Multi-petal sage leaf cap */}
            <path
              d="M95 24 C88 10 74 4 65 9 C69 20 82 26 95 24 Z"
              fill="#9bc0a3"
              stroke="#3f5d49"
              strokeWidth="2.4"
            />
            <path
              d="M95 24 L103 10"
              stroke="#3f5d49"
              strokeWidth="3.4"
              strokeLinecap="round"
            />
            <path
              d="M36 68 C47 38 72 24 96 24 C120 24 145 38 156 68 C140 70 128 66 116 60 L96 72 L76 60 C64 66 52 70 36 68 Z"
              fill={`url(#${capId})`}
              stroke="#3f5d49"
              strokeWidth="2.8"
              strokeLinejoin="round"
            />
            <path
              d="M96 25 L96 70 M76 34 L58 62 M116 34 L134 62"
              stroke="#3f5d49"
              strokeWidth="1.5"
              opacity="0.5"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>

      {/* Layer 2: Front Mochi Paws Gripping the Book Cover Lip (z-index: 25) */}
      <div
        className={`lm-peek-paws ${visible ? "is-visible" : ""} ${isReduced ? "is-reduced-motion" : ""}`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 64 112" width="46" height="82">
          <ellipse cx="26" cy="30" rx="16" ry="11" fill="rgba(18,25,46,0.22)" />
          <ellipse cx="26" cy="84" rx="16" ry="11" fill="rgba(18,25,46,0.22)" />
          <path
            d="M4 18 C16 14 34 15 38 25 C41 34 26 39 10 36 Z"
            fill="#faf2e4"
            stroke="#765c47"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d="M4 72 C16 68 34 69 38 79 C41 88 26 93 10 90 Z"
            fill="#faf2e4"
            stroke="#765c47"
            strokeWidth="3"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Layer 3: Unclipped Speech Bubble (z-index: 40) */}
      <div
        className={`lm-peek-bubble ${visible ? "is-visible" : ""} ${isReduced ? "is-reduced-motion" : ""}`}
        role="dialog"
        aria-live="polite"
        aria-hidden={!visible}
        inert={!visible}
      >
        <p className="lm-peek-quote">
          “Psst… ready to keep walking Chapter {activeChapterRoman} together?”
        </p>
        <div className="lm-peek-actions">
          <button type="button" className="lm-btn-primary" onClick={onContinue}>
            Continue →
          </button>
          <button type="button" className="lm-btn-ghost" onClick={onSnooze}>
            Stay a bit
          </button>
        </div>
      </div>
    </>
  );
};
