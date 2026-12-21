import React from "react";

const TIER_PALETTES = {
  spark: {
    outerStart: "#ff8c42",
    outerMid: "#ffb36b",
    outerEnd: "#ffe2a8",
    innerStart: "#ffb36b",
    innerMid: "#ffe2a8",
    innerEnd: "#fff9eb",
    haloCore: "#fff5d6",
    haloMid: "#ffb36b",
    haloEdge: "#ff8c42",
    sunburst: "#ffd39b",
    embers: ["#ffe2a8", "#ffb36b", "#fff5d6", "#ff9f43", "#ffd39b"],
    lanternFlame: "#ff8c42",
    lanternBody: "#ffecc2",
  },
  kindle: {
    outerStart: "#ff5400",
    outerMid: "#ff8811",
    outerEnd: "#ffd166",
    innerStart: "#ff9f1c",
    innerMid: "#ffd166",
    innerEnd: "#fff8d6",
    haloCore: "#fff3b0",
    haloMid: "#ff9f1c",
    haloEdge: "#ff5400",
    sunburst: "#ffc46b",
    embers: ["#ffd166", "#ff9f1c", "#fff3b0", "#ffd166", "#ff7a1a"],
    lanternFlame: "#ff6b1a",
    lanternBody: "#ffe694",
  },
  blaze: {
    outerStart: "#d90429",
    outerMid: "#ff5400",
    outerEnd: "#ffb703",
    innerStart: "#ff5400",
    innerMid: "#ffb703",
    innerEnd: "#fff3b0",
    haloCore: "#ffe694",
    haloMid: "#ff5400",
    haloEdge: "#d90429",
    sunburst: "#ff9f1c",
    embers: ["#ffb703", "#ff5400", "#fff3b0", "#fb8500", "#ef233c"],
    lanternFlame: "#ff4800",
    lanternBody: "#ffdf85",
  },
  supernova: {
    outerStart: "#6d28d9",
    outerMid: "#38bdf8",
    outerEnd: "#bae6fd",
    innerStart: "#38bdf8",
    innerMid: "#a5f3fc",
    innerEnd: "#fff7cc",
    haloCore: "#e0f2fe",
    haloMid: "#38bdf8",
    haloEdge: "#7c3aed",
    sunburst: "#7dd3fc",
    embers: ["#38bdf8", "#a855f7", "#fef08a", "#67e8f9", "#c084fc"],
    lanternFlame: "#0ea5e9",
    lanternBody: "#dff6ff",
  },
  legend: {
    outerStart: "#db2777",
    outerMid: "#f97316",
    outerEnd: "#fde047",
    innerStart: "#f59e0b",
    innerMid: "#fde047",
    innerEnd: "#ffffff",
    haloCore: "#fef9c3",
    haloMid: "#f43f5e",
    haloEdge: "#9333ea",
    sunburst: "#fde047",
    embers: ["#fde047", "#f43f5e", "#ffffff", "#c084fc", "#fb923c"],
    lanternFlame: "#f43f5e",
    lanternBody: "#fff2b2",
  },
};

function StarSparkle({ cx, cy, r = 6, fill = "#fff5d6", className = "" }) {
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
 * Fire-fused Lumi Lantern Spirit mascot for streak ignition celebrations.
 *
 * @param {Object} props
 * @param {"svg"|"painted"} [props.mode="svg"] - Choose fire-fused rigged SVG or painted WebP poses.
 * @param {"sleepy"|"leap"|"joy"|"voice"|"reading"} [props.phase="joy"] - Current animation phase.
 * @param {boolean} [props.showBurst=false] - Show sunburst rays, fire aura, and twin shockwaves.
 * @param {"spark"|"kindle"|"blaze"|"supernova"|"legend"} [props.tier="kindle"] - Streak milestone tier.
 */
export default function StreakLumiMascot({
  mode = "svg",
  phase = "joy",
  showBurst = false,
  tier = "kindle",
}) {
  const activeTier = Object.prototype.hasOwnProperty.call(TIER_PALETTES, tier) ? tier : "kindle";
  const palette = TIER_PALETTES[activeTier];
  const isCelebrating = phase === "leap" || phase === "joy";
  const isLit = isCelebrating || phase === "voice" || phase === "reading";
  const isFireActive = isCelebrating || showBurst;

  const animClass =
    phase === "leap"
      ? "aj-anim-leap"
      : phase === "joy"
      ? "aj-anim-joy"
      : phase === "voice"
      ? "aj-anim-listen"
      : "aj-anim-breathe";

  const paintedSrc =
    phase === "sleepy"
      ? "/lumi/lumi_sleepy.webp"
      : isCelebrating
      ? "/lumi/lumi_cheer.webp"
      : "/lumi/lumi_reading.webp";

  const gradPrefix = `ajStreak-${activeTier}`;

  return (
    <div
      className={`aj-lumi-stage aj-lumi-tier--${activeTier} ${isFireActive ? "is-fire-active" : ""}`}
      data-streak-tier={activeTier}
    >
      <div className={`aj-sunburst ${showBurst ? "is-lit" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 240 240">
          <g transform="translate(120,120)" stroke={palette.sunburst} strokeWidth="4" strokeLinecap="round" opacity="0.58">
            {Array.from({ length: 12 }, (_, i) => (
              <line key={i} x1="0" y1="-88" x2="0" y2="-112" transform={`rotate(${i * 30})`} />
            ))}
          </g>
        </svg>
      </div>

      {/* Twin concentric shockwave rings */}
      <div className={`aj-shock-ring ${phase === "leap" ? "is-fire" : ""}`} aria-hidden="true" />
      <div className={`aj-shock-ring aj-shock-ring--outer ${phase === "leap" ? "is-fire" : ""}`} aria-hidden="true" />

      {mode === "painted" ? (
        <div className={`aj-lumi-painted ${animClass}`}>
          <div className={`aj-lumi-painted-glow ${isLit ? "is-lit" : ""}`} aria-hidden="true" />
          <img src={paintedSrc} alt="Lumi lantern spirit" />
        </div>
      ) : (
        <svg viewBox="0 0 264 244" className="aj-lumi-svg" role="img" aria-label={`Lumi lantern spirit with ${activeTier} streak fire`}>
          <defs>
            <radialGradient id={`${gradPrefix}-emberHalo`} cx="50%" cy="54%" r="50%">
              <stop offset="0%" stopColor={palette.haloCore} stopOpacity="0.92" />
              <stop offset="42%" stopColor={palette.haloMid} stopOpacity="0.54" />
              <stop offset="76%" stopColor={palette.haloEdge} stopOpacity="0.24" />
              <stop offset="100%" stopColor={palette.haloEdge} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`${gradPrefix}-fireOuter`} x1="120" y1="204" x2="120" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={palette.outerStart} />
              <stop offset="55%" stopColor={palette.outerMid} />
              <stop offset="100%" stopColor={palette.outerEnd} />
            </linearGradient>
            <linearGradient id={`${gradPrefix}-fireInner`} x1="120" y1="200" x2="120" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={palette.innerStart} />
              <stop offset="60%" stopColor={palette.innerMid} />
              <stop offset="100%" stopColor={palette.innerEnd} />
            </linearGradient>
            <radialGradient id={`${gradPrefix}-haloGrad`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={palette.haloCore} stopOpacity="0.98" />
              <stop offset="48%" stopColor={palette.innerMid} stopOpacity="0.72" />
              <stop offset="100%" stopColor={palette.haloEdge} stopOpacity="0" />
            </radialGradient>
            <radialGradient id={`${gradPrefix}-mochiGrad`} cx="46%" cy="35%" r="68%">
              <stop offset="0%" stopColor="#fffdf6" />
              <stop offset="72%" stopColor="#f7efe0" />
              <stop offset="100%" stopColor="#e9dbc2" />
            </radialGradient>
            <linearGradient id={`${gradPrefix}-sageGrad`} x1="112" y1="38" x2="112" y2="96" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7fa88b" />
              <stop offset="100%" stopColor="#4e785c" />
            </linearGradient>
            <linearGradient id={`${gradPrefix}-goldCrown`} x1="90" y1="16" x2="140" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fff5b8" />
              <stop offset="50%" stopColor="#ffd166" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>

          {/* Outer Ember Glow Halo */}
          <ellipse
            cx="124"
            cy="134"
            rx="116"
            ry="104"
            fill={`url(#${gradPrefix}-emberHalo)`}
            className={`aj-fire-halo ${isFireActive ? "is-roaring" : ""}`}
            aria-hidden="true"
          />

          {/* Layered Roaring SVG Fire Aura behind Lumi */}
          <g className={`aj-fire-aura ${isFireActive ? "is-roaring" : ""}`} aria-hidden="true">
            <path
              className="aj-flame-tongue aj-flame-tongue--outer"
              d="M52 178 C32 146 38 106 62 84 C56 108 66 116 74 96 C72 64 96 34 122 20 C120 48 134 58 144 40 C158 58 176 74 176 104 C186 92 194 102 190 124 C206 144 198 178 174 196 C152 208 86 208 52 178 Z"
              fill={`url(#${gradPrefix}-fireOuter)`}
              opacity="0.88"
            />
            <path
              className="aj-flame-tongue aj-flame-tongue--mid"
              d="M64 182 C48 156 54 122 74 104 C72 124 82 128 88 110 C90 80 108 54 124 42 C126 66 138 72 146 58 C160 76 170 96 168 122 C178 114 184 126 178 146 C188 164 176 188 154 198 C130 206 86 202 64 182 Z"
              fill={`url(#${gradPrefix}-fireInner)`}
              opacity="0.84"
            />
            <g className="aj-ember-wisps">
              <circle cx="56" cy="72" r="4" fill={palette.embers[0]} className="aj-ember aj-ember--1" />
              <circle cx="182" cy="64" r="3.5" fill={palette.embers[1]} className="aj-ember aj-ember--2" />
              <circle cx="94" cy="36" r="3" fill={palette.embers[2]} className="aj-ember aj-ember--3" />
              <circle cx="152" cy="32" r="3.2" fill={palette.embers[3]} className="aj-ember aj-ember--4" />
              <circle cx="42" cy="116" r="2.8" fill={palette.embers[4]} className="aj-ember aj-ember--5" />
            </g>

            {/* Tier-specific background fire choreography */}
            {activeTier === "blaze" && (
              <g className="aj-tier-blaze aj-blaze-vortex">
                <ellipse
                  cx="124"
                  cy="132"
                  rx="86"
                  ry="72"
                  fill="none"
                  stroke="#ffb703"
                  strokeWidth="3.5"
                  strokeDasharray="24 14 10 14"
                  opacity="0.85"
                  className="aj-vortex-ring aj-vortex-ring--inner"
                />
                <ellipse
                  cx="124"
                  cy="132"
                  rx="102"
                  ry="86"
                  fill="none"
                  stroke="#ff5400"
                  strokeWidth="3"
                  strokeDasharray="34 18 12 18"
                  opacity="0.72"
                  className="aj-vortex-ring aj-vortex-ring--outer"
                />
              </g>
            )}

            {activeTier === "legend" && (
              <g className="aj-tier-legend aj-phoenix-wings">
                <path
                  className="aj-phoenix-wing aj-phoenix-wing--left"
                  d="M108 136 C78 122 36 82 14 48 C34 52 54 66 64 78 C50 56 38 36 28 18 C52 28 74 52 88 76 C84 52 86 30 92 14 C104 38 110 74 114 114 Z"
                  fill={`url(#${gradPrefix}-fireOuter)`}
                  stroke="#fde047"
                  strokeWidth="1.8"
                  opacity="0.92"
                />
                <path
                  className="aj-phoenix-wing aj-phoenix-wing--right"
                  d="M140 136 C170 122 212 82 234 48 C214 52 194 66 184 78 C198 56 210 36 220 18 C196 28 174 52 160 76 C164 52 162 30 156 14 C144 38 138 74 134 114 Z"
                  fill={`url(#${gradPrefix}-fireOuter)`}
                  stroke="#fde047"
                  strokeWidth="1.8"
                  opacity="0.92"
                />
              </g>
            )}
          </g>

          <ellipse cx="122" cy="210" rx="60" ry="11" fill="rgba(30,45,39,0.18)" />

          <g className={`aj-rig-root ${animClass}`} transform="translate(8, 10)">
            {/* Supernova blue-violet thruster plume under Lumi */}
            {activeTier === "supernova" && (
              <g className="aj-tier-supernova aj-thruster-plume" aria-hidden="true">
                <path
                  d="M92 184 C88 206 102 224 114 234 C126 224 140 206 136 184 Z"
                  fill={`url(#${gradPrefix}-fireOuter)`}
                  opacity="0.92"
                />
                <path
                  d="M102 184 C100 198 108 212 114 220 C120 212 128 198 126 184 Z"
                  fill="#e0f2fe"
                  opacity="0.96"
                />
              </g>
            )}

            {/* Left Stubby Arm */}
            <g className={`aj-arm-left ${isCelebrating ? "is-up" : ""}`}>
              <path
                d="M68 128 C44 122 36 106 46 97 C55 90 68 102 78 118 Z"
                fill={`url(#${gradPrefix}-mochiGrad)`}
                stroke="#7a624d"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              {activeTier === "kindle" && (
                <g className="aj-tier-kindle aj-cheer-fan" aria-hidden="true">
                  <path
                    d="M44 96 L28 78 L38 75 L46 92 Z M42 94 L20 88 L26 79 L44 91 Z M46 93 L38 70 L48 72 L48 92 Z"
                    fill="#ffd166"
                    stroke="#ff6b1a"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </g>
              )}
            </g>

            {/* Right Arm + Wooden Stick + Glowing Paper Lantern */}
            <g className={`aj-arm-lantern ${isCelebrating ? "is-up" : ""}`}>
              <path d="M150 132 L188 60 C191 54 198 56 196 63" fill="none" stroke="#8a6244" strokeWidth="5.2" strokeLinecap="round" />
              <path
                d="M150 120 C166 116 172 128 158 138 C150 142 144 134 146 124 Z"
                fill={`url(#${gradPrefix}-mochiGrad)`}
                stroke="#7a624d"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />

              <g className={`aj-lantern-hang ${isLit ? "is-sway" : ""}`}>
                <circle cx="194" cy="96" r="50" fill={`url(#${gradPrefix}-haloGrad)`} opacity={isLit ? 0.98 : 0.1} />
                <line x1="194" y1="62" x2="194" y2="75" stroke="#7a624d" strokeWidth="2.5" strokeLinecap="round" />
                <rect x="184" y="74" width="20" height="5" rx="2" fill="#8a6244" />
                <path
                  d="M181 79 L207 79 L212 98 L205 114 L183 114 L176 98 Z"
                  fill={isLit ? palette.lanternBody : "#e8e0cf"}
                  stroke="#7a624d"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                <path d="M189 79 L186 98 L189 114 M199 79 L202 98 L199 114" fill="none" stroke="#8a6244" strokeWidth="1.5" opacity="0.55" />
                <rect x="185" y="114" width="18" height="4.5" rx="2" fill="#8a6244" />
                <g className={isLit ? "aj-flame-live" : ""} opacity={isLit ? 1 : 0.2}>
                  {activeTier === "legend" ? (
                    <g className="aj-solar-orb">
                      <circle cx="194" cy="96" r="10.5" fill="#fde047" stroke="#f43f5e" strokeWidth="2" />
                      <circle cx="194" cy="96" r="5.5" fill="#ffffff" />
                    </g>
                  ) : (
                    <>
                      <path
                        d="M194 83 C194 83 203 93 203 100 C203 105.5 199 110 194 110 C189 110 185 105.5 185 100 C185 93 194 83 194 83 Z"
                        fill={palette.lanternFlame}
                      />
                      <path
                        d="M194 92 C194 92 198.5 96.5 198.5 101 C198.5 104 196.5 106.5 194 106.5 C191.5 106.5 189.5 104 189.5 101 C189.5 96.5 194 92 194 92 Z"
                        fill="#fff8d6"
                      />
                    </>
                  )}
                </g>
              </g>
            </g>

            {/* Plump Feet */}
            <ellipse cx="90" cy="186" rx="16" ry="11" fill={`url(#${gradPrefix}-mochiGrad)`} stroke="#7a624d" strokeWidth="3.2" />
            <g className={`aj-foot-right ${isCelebrating ? "is-kick" : ""}`}>
              <ellipse cx="140" cy="186" rx="16" ry="11" fill={`url(#${gradPrefix}-mochiGrad)`} stroke="#7a624d" strokeWidth="3.2" />
            </g>

            {/* Chubby Mochi Body */}
            <path
              d="M72 110 C70 84 86 72 114 72 C142 72 158 84 156 110 C164 130 168 152 162 170 C156 186 138 192 114 192 C90 192 72 186 66 170 C60 152 64 130 72 110 Z"
              fill={`url(#${gradPrefix}-mochiGrad)`}
              stroke="#7a624d"
              strokeWidth="3.4"
              strokeLinejoin="round"
            />

            {/* Blaze fluttering flame-ribbon scarf */}
            {activeTier === "blaze" && (
              <g className="aj-tier-blaze aj-flame-scarf" aria-hidden="true">
                <path
                  d="M66 136 C46 140 30 132 18 144 C32 152 46 150 64 146 Z"
                  fill="#ff5400"
                  stroke="#9d0208"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  className="aj-scarf-tail"
                />
                <path
                  d="M70 132 C94 142 134 142 158 132 C158 140 134 150 114 150 C94 150 70 140 70 132 Z"
                  fill="#ffb703"
                  stroke="#d90429"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
              </g>
            )}

            {/* Rosy Cheeks */}
            <ellipse cx="86" cy="122" rx="9" ry="5.2" fill="#f3b29b" opacity="0.78" />
            <ellipse cx="142" cy="122" rx="9" ry="5.2" fill="#f3b29b" opacity="0.78" />

            {/* Faces */}
            {phase === "sleepy" && (
              <g>
                <path d="M90 114 Q96 119 102 114" fill="none" stroke="#534133" strokeWidth="3.2" strokeLinecap="round" />
                <path d="M126 114 Q132 119 138 114" fill="none" stroke="#534133" strokeWidth="3.2" strokeLinecap="round" />
                <path d="M110 123 Q114 120 118 123" fill="none" stroke="#534133" strokeWidth="2.6" strokeLinecap="round" />
              </g>
            )}

            {isCelebrating && (
              <g>
                <path d="M89 114 Q96 105 103 114" fill="none" stroke="#534133" strokeWidth="3.4" strokeLinecap="round" />
                <path d="M125 114 Q132 105 139 114" fill="none" stroke="#534133" strokeWidth="3.4" strokeLinecap="round" />
                <path d="M106 119 Q114 132 122 119 Z" fill="#d97566" stroke="#534133" strokeWidth="2.5" strokeLinejoin="round" />
              </g>
            )}

            {(phase === "voice" || phase === "reading") && (
              <g>
                <g className="aj-blink">
                  <circle cx="96" cy="113" r="4.3" fill="#46362a" />
                  <circle cx="132" cy="113" r="4.3" fill="#46362a" />
                </g>
                <path d="M108 121 Q114 126 120 121" fill="none" stroke="#534133" strokeWidth="2.8" strokeLinecap="round" />
              </g>
            )}

            {/* Supernova cool star-shaped shades */}
            {activeTier === "supernova" && (
              <g className="aj-tier-supernova aj-star-shades" aria-hidden="true">
                <line x1="74" y1="112" x2="86" y2="112" stroke="#1e1b4b" strokeWidth="2.8" strokeLinecap="round" />
                <line x1="106" y1="112" x2="122" y2="112" stroke="#1e1b4b" strokeWidth="2.8" strokeLinecap="round" />
                <line x1="142" y1="112" x2="154" y2="112" stroke="#1e1b4b" strokeWidth="2.8" strokeLinecap="round" />
                <polygon
                  points="96,97 100,106 110,107 102,114 104,124 96,119 88,124 90,114 82,107 92,106"
                  fill="#0f172a"
                  stroke="#38bdf8"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <polygon
                  points="132,97 136,106 146,107 138,114 140,124 132,119 124,124 126,114 118,107 128,106"
                  fill="#0f172a"
                  stroke="#38bdf8"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </g>
            )}

            {/* Wide Multi-Petal Sage Leaf Cap */}
            <g className={`aj-leaf-hat ${phase === "leap" ? "is-pop" : ""}`}>
              <path d="M114 50 C108 35 96 29 88 34 C91 45 102 51 114 50 Z" fill="#739e7f" stroke="#3c5e47" strokeWidth="2.8" strokeLinejoin="round" />
              <path d="M114 50 L121 36" fill="none" stroke="#3c5e47" strokeWidth="3.4" strokeLinecap="round" />
              <path
                d="M52 88 C62 60 88 48 114 48 C140 48 166 60 176 88 C160 84 148 92 134 83 C122 92 106 92 94 83 C80 92 68 84 52 88 Z"
                fill={`url(#${gradPrefix}-sageGrad)`}
                stroke="#3c5e47"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              <path d="M94 83 C102 64 114 48 114 48 C114 48 126 64 134 83 L114 91 Z" fill="#86b092" stroke="#3c5e47" strokeWidth="2.6" strokeLinejoin="round" />
              <path d="M114 49 L114 89 M86 58 L74 84 M142 58 L154 84" fill="none" stroke="#3c5e47" strokeWidth="1.8" opacity="0.55" strokeLinecap="round" />

              {/* Spark tier: blinking star-bursts around leaf cap */}
              {activeTier === "spark" && (
                <g className="aj-tier-spark aj-spark-stars" aria-hidden="true">
                  <StarSparkle cx={66} cy={48} r={7.5} fill="#ffe2a8" className="aj-star-twinkle aj-star-twinkle--1" />
                  <StarSparkle cx={162} cy={46} r={8.5} fill="#ffb36b" className="aj-star-twinkle aj-star-twinkle--2" />
                  <StarSparkle cx={114} cy={22} r={6.5} fill="#fff9eb" className="aj-star-twinkle aj-star-twinkle--3" />
                </g>
              )}

              {/* Supernova tier: 3 orbiting mini flame orbs around leaf cap */}
              {activeTier === "supernova" && (
                <g className="aj-tier-supernova aj-plasma-orbs" aria-hidden="true">
                  <circle cx="72" cy="46" r="6" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1.8" className="aj-plasma-orb aj-plasma-orb--1" />
                  <circle cx="158" cy="46" r="5.5" fill="#a855f7" stroke="#f3e8ff" strokeWidth="1.8" className="aj-plasma-orb aj-plasma-orb--2" />
                  <circle cx="114" cy="20" r="6.5" fill="#fef08a" stroke="#38bdf8" strokeWidth="1.8" className="aj-plasma-orb aj-plasma-orb--3" />
                </g>
              )}

              {/* Legend tier: golden leaf-crown descending onto cap */}
              {activeTier === "legend" && (
                <g className="aj-tier-legend aj-legend-crown" aria-hidden="true">
                  <path
                    d="M84 48 L78 24 L98 36 L114 14 L130 36 L150 24 L144 48 Z"
                    fill={`url(#${gradPrefix}-goldCrown)`}
                    stroke="#b45309"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  />
                  <circle cx="114" cy="36" r="4" fill="#f43f5e" stroke="#fff9eb" strokeWidth="1.4" />
                  <circle cx="94" cy="40" r="2.8" fill="#38bdf8" />
                  <circle cx="134" cy="40" r="2.8" fill="#38bdf8" />
                </g>
              )}
            </g>
          </g>
        </svg>
      )}
    </div>
  );
}
