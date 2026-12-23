import React, { useEffect, useId, useState } from "react";

export type LumiRecapVariant = "star" | "lantern" | "tea" | "writing";

export interface LumiRecapSvgProps {
  variant: LumiRecapVariant;
  className?: string;
  size?: number | string;
  ariaLabel?: string;
  reducedMotion?: boolean;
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
 * Self-contained storybook Lumi SVG for Recap, Creation Theatre & Story Trail.
 * Uses React's useId() so gradient IDs never collide across multiple mounted SVGs,
 * locks the hanging lantern pivot with native SVG <animateTransform additive="sum">,
 * and omits indefinite SVG animations when reduced motion is active.
 */
export const LumiRecapSvg: React.FC<LumiRecapSvgProps> = ({
  variant,
  className = "",
  size = "100%",
  ariaLabel = "Lumi mascot",
  reducedMotion = false,
}) => {
  const rawId = useId();
  const id = rawId.replace(/:/g, "");
  const [domReduced, setDomReduced] = useState<boolean>(() => isDomReducedMotion());

  useEffect(() => {
    setDomReduced(isDomReducedMotion());
    if (typeof window === "undefined") return;

    const mq = typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
    const sync = () => setDomReduced(isDomReducedMotion());
    mq?.addEventListener?.("change", sync);

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined" && document.documentElement) {
      observer = new MutationObserver(sync);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    }

    return () => {
      mq?.removeEventListener?.("change", sync);
      observer?.disconnect();
    };
  }, []);

  const isReduced = Boolean(reducedMotion || domReduced);
  const svgClassName = [
    "lm-lumi-svg",
    isReduced ? "is-reduced-motion" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <svg
      viewBox="0 0 230 225"
      width={size}
      height={size}
      className={svgClassName}
      style={{ overflow: "visible", display: "block" }}
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <radialGradient id={`${id}-mochi`} cx="44%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#fffdf8" />
          <stop offset="70%" stopColor="#f8efdf" />
          <stop offset="100%" stopColor="#e8d6b8" />
        </radialGradient>
        <radialGradient id={`${id}-cheek`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f1a48a" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#f1a48a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-halo`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe285" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#ffaa33" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-cap`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#96bb9f" />
          <stop offset="100%" stopColor="#4c7258" />
        </linearGradient>
      </defs>

      <ellipse cx="115" cy="204" rx="48" ry="9" fill="rgba(26,40,32,0.14)" />
      <ellipse cx="90" cy="192" rx="14" ry="10" fill={`url(#${id}-mochi)`} stroke="#765c47" strokeWidth="3" />
      <ellipse cx="140" cy="192" rx="14" ry="10" fill={`url(#${id}-mochi)`} stroke="#765c47" strokeWidth="3" />

      {/* Chubby mochi body */}
      <path
        d="M77 114 C75 88 91 74 115 74 C139 74 155 88 153 114 C163 134 166 158 157 176 C149 190 132 195 115 195 C98 195 81 190 73 176 C64 158 67 134 77 114 Z"
        fill={`url(#${id}-mochi)`}
        stroke="#765c47"
        strokeWidth="3.2"
      />
      <ellipse cx="90" cy="130" rx="11" ry="6.5" fill={`url(#${id}-cheek)`} />
      <ellipse cx="140" cy="130" rx="11" ry="6.5" fill={`url(#${id}-cheek)`} />

      {/* Face */}
      {variant === "writing" ? (
        <g>
          <circle cx="100" cy="122" r="4.3" fill="#4c3a2c" />
          <circle cx="130" cy="122" r="4.3" fill="#4c3a2c" />
          <path d="M110 130 Q115 135 120 130" fill="none" stroke="#534031" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <path d="M93 120 Q100 112 107 120" fill="none" stroke="#534031" strokeWidth="3.3" strokeLinecap="round" />
          <path d="M123 120 Q130 112 137 120" fill="none" stroke="#534031" strokeWidth="3.3" strokeLinecap="round" />
          <path d="M108 128 Q115 135 122 128" fill="none" stroke="#534031" strokeWidth="2.9" strokeLinecap="round" />
        </g>
      )}

      {/* Props by variant */}
      {variant === "star" && (
        <g>
          <circle cx="115" cy="160" r="32" fill={`url(#${id}-halo)`} opacity="0.88" />
          <path
            d="M115 137 L121 151 L136 153 L125 163 L128 178 L115 170 L102 178 L105 163 L94 153 L109 151 Z"
            fill="#ffd66b"
            stroke="#8a6035"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </g>
      )}

      {variant === "tea" && (
        <g>
          <path
            className="lm-tea-steam"
            d="M109 148 Q105 140 111 134 M121 146 Q126 138 120 132"
            fill="none"
            stroke="#b5a594"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path d="M132 162 C140 162 140 173 131 173" fill="none" stroke="#557761" strokeWidth="3" />
          <path
            d="M98 156 L132 156 L129 178 C128 183 122 186 115 186 C108 186 102 183 101 178 Z"
            fill="#77a085"
            stroke="#42614d"
            strokeWidth="2.5"
          />
        </g>
      )}

      {variant === "writing" && (
        <g>
          <path d="M46 196 L86 178 L142 190 L104 212 Z" fill="#4c7258" stroke="#32503c" strokeWidth="2.3" />
          <path d="M52 192 L88 176 L136 187 L101 206 Z" fill="#fffdf6" stroke="#765c47" strokeWidth="2" />
          <g>
            {!isReduced && (
              <animateTransform
                attributeName="transform"
                type="rotate"
                values="-8 98 178; 5 98 178; -8 98 178"
                dur="0.9s"
                repeatCount="indefinite"
              />
            )}
            <path d="M92 188 L112 144" stroke="#5c4636" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M102 166 C98 148 108 131 124 125 C122 143 116 158 105 166 Z" fill="#f9e6ba" stroke="#8a643b" strokeWidth="2.2" />
          </g>
        </g>
      )}

      {variant === "lantern" && (
        <g>
          <path d="M150 156 L170 80 C174 73 179 70 184 72" fill="none" stroke="#865f40" strokeWidth="5" strokeLinecap="round" />
          {/* Locked lantern pivot at exact twig tip (184, 72) */}
          <g transform="translate(184, 72)">
            <g>
              {!isReduced && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  values="-8 0 0; 9 0 0; -8 0 0"
                  dur="1.8s"
                  repeatCount="indefinite"
                  additive="sum"
                />
              )}
              <circle cx="0" cy="30" r="34" fill={`url(#${id}-halo)`} opacity="0.9" />
              <path d="M-11 16 L11 16 L15 30 L10 44 L-10 44 L-15 30 Z" fill="#ffd977" stroke="#6b4e38" strokeWidth="2.4" />
              <path d="M0 22 C0 22 6 30 5 36 C4.5 40 2 41 0 41 C-2 41 -4.5 40 -5 36 C-6 30 0 22 0 22 Z" fill="#ff871f" />
            </g>
          </g>
        </g>
      )}

      {/* Multi-petal sage leaf cap */}
      <path d="M114 52 C107 37 94 31 85 36 C89 48 102 53 114 52 Z" fill="#9bc0a3" stroke="#3f5d49" strokeWidth="2.6" />
      <path d="M114 52 L122 37" stroke="#3f5d49" strokeWidth="3.5" strokeLinecap="round" />
      <path
        d="M54 94 C65 66 90 52 115 52 C140 52 165 66 176 94 C159 96 146 92 135 86 L115 98 L95 86 C84 92 71 96 54 94 Z"
        fill={`url(#${id}-cap)`}
        stroke="#3f5d49"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path d="M115 53 L115 96 M94 62 L78 88 M136 62 L152 88" stroke="#3f5d49" strokeWidth="1.4" opacity="0.5" strokeLinecap="round" />
    </svg>
  );
};
