import React from "react";

const FLAME_PALETTES = {
  spark: {
    haloCore: "#fff5d6",
    haloMid: "#ffb36b",
    haloEdge: "#ff8c42",
    rayColor: "#d97706",
    outerStart: "#ff7a18",
    outerMid: "#ffa63b",
    outerEnd: "#d97706",
    midStart: "#ff9a2e",
    midEnd: "#ffdf8e",
    coreStart: "#ffd670",
    coreEnd: "#fffbe6",
    accent: "#b45309",
    secondary: "#c2410c",
    ring: "#d97706",
  },
  kindle: {
    haloCore: "#fff3b0",
    haloMid: "#ff9600",
    haloEdge: "#ff5400",
    rayColor: "#ffc857",
    outerStart: "#ff5400",
    outerMid: "#ff9600",
    outerEnd: "#ffd166",
    midStart: "#ff7b00",
    midEnd: "#ffe066",
    coreStart: "#ffc800",
    coreEnd: "#fff9db",
    accent: "#ffd166",
    secondary: "#ff7a1a",
    ring: "#ff9f1c",
  },
  blaze: {
    haloCore: "#ffe694",
    haloMid: "#ff5400",
    haloEdge: "#d90429",
    rayColor: "#ffb703",
    outerStart: "#d90429",
    outerMid: "#ff5400",
    outerEnd: "#ffb703",
    midStart: "#ff5400",
    midEnd: "#ffd166",
    coreStart: "#ffb703",
    coreEnd: "#fff8d6",
    accent: "#fff3b0",
    secondary: "#ff5400",
    ring: "#ffb703",
  },
  supernova: {
    haloCore: "#e0f2fe",
    haloMid: "#38bdf8",
    haloEdge: "#7c3aed",
    rayColor: "#0369a1",
    outerStart: "#6d28d9",
    outerMid: "#0ea5e9",
    outerEnd: "#0284c7",
    midStart: "#38bdf8",
    midEnd: "#a5f3fc",
    coreStart: "#e0f2fe",
    coreEnd: "#ffffff",
    accent: "#b45309",
    secondary: "#7e22ce",
    ring: "#0284c7",
  },
  legend: {
    haloCore: "#fef9c3",
    haloMid: "#f43f5e",
    haloEdge: "#9333ea",
    rayColor: "#ca8a04",
    outerStart: "#db2777",
    outerMid: "#f97316",
    outerEnd: "#d97706",
    midStart: "#f43f5e",
    midEnd: "#fef08a",
    coreStart: "#fde047",
    coreEnd: "#ffffff",
    accent: "#be123c",
    secondary: "#d97706",
    ring: "#f43f5e",
  },
};

function DiamondSpark({ cx, cy, size = 7, fill, className = "" }) {
  const s = size;
  const d = `M ${cx} ${cy - s} L ${cx + s * 0.72} ${cy} L ${cx} ${cy + s} L ${cx - s * 0.72} ${cy} Z`;
  return <path d={d} fill={fill} className={className} />;
}

function FourPointStar({ cx, cy, r = 8, fill, className = "" }) {
  const inner = r * 0.34;
  const d = [
    `M ${cx} ${cy - r}`,
    `L ${cx + inner} ${cy - inner}`,
    `L ${cx + r} ${cy}`,
    `L ${cx + inner} ${cy + inner}`,
    `L ${cx} ${cy + r}`,
    `L ${cx - inner} ${cy + inner}`,
    `L ${cx - r} ${cy}`,
    `L ${cx - inner} ${cy - inner}`,
    "Z",
  ].join(" ");
  return <path d={d} fill={fill} className={className} />;
}

/**
 * Duolingo-inspired layered geometric flame hero for StreakCelebrationModal.
 *
 * @param {Object} props
 * @param {"spark"|"kindle"|"blaze"|"supernova"|"legend"} [props.tier="kindle"]
 * @param {string} [props.phase="ignite"]
 * @param {boolean} [props.showBurst=true]
 * @param {boolean} [props.reducedMotion=false]
 */
export default function StreakFlameHero({
  tier = "kindle",
  phase = "ignite",
  showBurst = true,
  reducedMotion = false,
}) {
  const activeTier = Object.prototype.hasOwnProperty.call(FLAME_PALETTES, tier) ? tier : "kindle";
  const palette = FLAME_PALETTES[activeTier];
  const isIgnited = showBurst || phase === "ignite" || phase === "joy" || phase === "leap";
  const gradId = `ajFlame-${activeTier}`;

  return (
    <div
      className={`aj-streak-flame-stage aj-flame-tier--${activeTier} aj-tier-${activeTier} ${
        isIgnited ? "is-ignited" : ""
      }${reducedMotion ? " is-reduced" : ""}`}
      data-streak-flame="true"
      data-streak-tier={activeTier}
    >
      {/* Rotating radial sunburst rays */}
      <div className={`aj-flame-rays ${isIgnited ? "is-lit" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 240 240">
          <g transform="translate(120,124)" opacity="0.62">
            {Array.from({ length: 12 }, (_, i) => (
              <polygon
                key={i}
                points="-4,-114 4,-114 1.5,-78 -1.5,-78"
                fill={palette.rayColor}
                transform={`rotate(${i * 30})`}
              />
            ))}
          </g>
        </svg>
      </div>

      {/* Twin expanding shockwave rings */}
      <div className={`aj-flame-shock ${isIgnited ? "is-active" : ""}`} aria-hidden="true" />
      <div
        className={`aj-flame-shock aj-flame-shock--outer ${isIgnited ? "is-active" : ""}`}
        aria-hidden="true"
      />

      <svg
        viewBox="0 0 240 240"
        className="aj-flame-svg"
        role="img"
        aria-label={`${activeTier} streak flame`}
      >
        <defs>
          <radialGradient id={`${gradId}-halo`} cx="50%" cy="54%" r="50%">
            <stop offset="0%" stopColor={palette.haloCore} stopOpacity="0.92" />
            <stop offset="46%" stopColor={palette.haloMid} stopOpacity="0.48" />
            <stop offset="78%" stopColor={palette.haloEdge} stopOpacity="0.18" />
            <stop offset="100%" stopColor={palette.haloEdge} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${gradId}-outer`} x1="120" y1="204" x2="120" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.outerStart} />
            <stop offset="56%" stopColor={palette.outerMid} />
            <stop offset="100%" stopColor={palette.outerEnd} />
          </linearGradient>
          <linearGradient id={`${gradId}-mid`} x1="120" y1="200" x2="120" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.midStart} />
            <stop offset="100%" stopColor={palette.midEnd} />
          </linearGradient>
          <linearGradient id={`${gradId}-core`} x1="120" y1="196" x2="120" y2="108" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.coreStart} />
            <stop offset="100%" stopColor={palette.coreEnd} />
          </linearGradient>
        </defs>

        {/* Ground pedestal shadow & glow */}
        <ellipse cx="120" cy="206" rx="54" ry="10" className="aj-flame-shadow" />
        <ellipse
          cx="120"
          cy="132"
          rx="102"
          ry="96"
          fill={`url(#${gradId}-halo)`}
          className={`aj-flame-halo ${isIgnited ? "is-roaring" : ""}`}
        />

        <g className={`aj-flame-body ${isIgnited ? "is-roaring" : ""}`}>
          {/* Tier 3+ Blaze / Supernova / Legend energy rings */}
          {activeTier === "blaze" && (
            <g className="aj-flame-tier-fx aj-tier-blaze">
              <ellipse
                cx="120"
                cy="134"
                rx="78"
                ry="68"
                fill="none"
                stroke={palette.ring}
                strokeWidth="3.5"
                strokeDasharray="24 14 10 14"
                opacity="0.86"
                className="aj-flame-orbit aj-flame-orbit--inner"
              />
              <ellipse
                cx="120"
                cy="134"
                rx="94"
                ry="82"
                fill="none"
                stroke={palette.outerStart}
                strokeWidth="2.8"
                strokeDasharray="30 18 12 18"
                opacity="0.72"
                className="aj-flame-orbit aj-flame-orbit--outer"
              />
            </g>
          )}

          {activeTier === "supernova" && (
            <g className="aj-flame-tier-fx aj-tier-supernova">
              <circle
                cx="120"
                cy="132"
                r="82"
                fill="none"
                stroke={palette.ring}
                strokeWidth="3"
                strokeDasharray="18 10 6 10"
                opacity="0.85"
                className="aj-flame-orbit aj-flame-orbit--inner"
              />
              <circle
                cx="120"
                cy="132"
                r="96"
                fill="none"
                stroke={palette.secondary}
                strokeWidth="2.5"
                strokeDasharray="26 16"
                opacity="0.72"
                className="aj-flame-orbit aj-flame-orbit--outer"
              />
            </g>
          )}

          {activeTier === "legend" && (
            <g className="aj-flame-tier-fx aj-tier-legend">
              {/* Phoenix wing-flares */}
              <path
                className="aj-flame-wing aj-flame-wing--left"
                d="M84 152 C54 138 30 108 18 76 C36 82 52 94 62 106 C50 86 42 66 36 48 C58 58 76 80 86 104 Z"
                fill={`url(#${gradId}-outer)`}
                stroke={palette.secondary}
                strokeWidth="1.6"
                opacity="0.92"
              />
              <path
                className="aj-flame-wing aj-flame-wing--right"
                d="M156 152 C186 138 210 108 222 76 C204 82 188 94 178 106 C190 86 198 66 204 48 C182 58 164 80 154 104 Z"
                fill={`url(#${gradId}-outer)`}
                stroke={palette.secondary}
                strokeWidth="1.6"
                opacity="0.92"
              />
            </g>
          )}

          {/* Flickering side flame licks behind main silhouette */}
          <path
            className="aj-flame-lick aj-flame-lick--left"
            d="M72 162 C52 142 54 110 70 88 C68 106 76 116 86 126 C84 144 80 156 72 162 Z"
            fill={`url(#${gradId}-outer)`}
            opacity="0.88"
          />
          <path
            className="aj-flame-lick aj-flame-lick--right"
            d="M168 162 C188 142 184 106 168 84 C170 102 162 114 154 126 C156 144 160 156 168 162 Z"
            fill={`url(#${gradId}-outer)`}
            opacity="0.88"
          />

          {/* Main Duolingo-inspired sculpted outer flame */}
          <path
            className="aj-flame-outer"
            d="M120 28 C126 52 144 68 154 88 C162 78 172 84 170 102 C184 120 184 154 166 176 C154 192 138 199 120 199 C102 199 86 192 74 176 C56 154 56 120 70 102 C68 84 78 78 86 88 C96 68 114 52 120 28 Z"
            fill={`url(#${gradId}-outer)`}
          />

          {/* Warm mid-flame layer */}
          <path
            className="aj-flame-mid"
            d="M120 64 C132 82 148 98 152 120 C162 136 158 166 144 182 C136 191 128 195 120 195 C112 195 104 191 96 182 C82 166 78 136 88 120 C92 98 108 82 120 64 Z"
            fill={`url(#${gradId}-mid)`}
          />

          {/* Bright glowing inner core */}
          <path
            className="aj-flame-core"
            d="M120 108 C132 122 140 138 138 158 C136 174 129 188 120 188 C111 188 104 174 102 158 C100 138 108 122 120 108 Z"
            fill={`url(#${gradId}-core)`}
          />

          {/* Crisp vector highlight crescent */}
          <path
            d="M84 148 C82 130 90 112 100 100 C95 116 92 134 94 150 C95 156 85 156 84 148 Z"
            fill="#ffffff"
            opacity="0.3"
          />

          {/* Rising & bursting geometric sparks / confetti shapes */}
          <g className="aj-flame-sparks-group">
            <FourPointStar cx={54} cy={72} r={8.5} fill={palette.accent} className="aj-flame-spark aj-flame-spark--1" />
            <FourPointStar cx={186} cy={66} r={9.5} fill={palette.secondary} className="aj-flame-spark aj-flame-spark--2" />
            <DiamondSpark cx={74} cy={42} size={6.5} fill={palette.ring} className="aj-flame-spark aj-flame-spark--3" />
            <DiamondSpark cx={166} cy={38} size={6} fill={palette.accent} className="aj-flame-spark aj-flame-spark--4" />
            <circle cx={42} cy={118} r={4.2} fill={palette.secondary} className="aj-flame-spark aj-flame-spark--5" />
            <circle cx={198} cy={116} r={4.2} fill={palette.accent} className="aj-flame-spark aj-flame-spark--6" />
            {(activeTier === "blaze" || activeTier === "supernova" || activeTier === "legend") && (
              <>
                <DiamondSpark cx={34} cy={92} size={5.5} fill={palette.ring} className="aj-flame-spark aj-flame-spark--7" />
                <DiamondSpark cx={206} cy={88} size={5.5} fill={palette.ring} className="aj-flame-spark aj-flame-spark--8" />
              </>
            )}
            {(activeTier === "supernova" || activeTier === "legend") && (
              <FourPointStar cx={120} cy={14} r={7.5} fill={palette.ring} className="aj-flame-spark aj-flame-spark--9" />
            )}
          </g>
        </g>
      </svg>
    </div>
  );
}
