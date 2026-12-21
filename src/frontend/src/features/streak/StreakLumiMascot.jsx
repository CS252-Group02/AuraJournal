import React from "react";

/**
 * Fire-fused Lumi Lantern Spirit mascot for streak ignition celebrations.
 *
 * @param {Object} props
 * @param {"svg"|"painted"} [props.mode="svg"] - Choose fire-fused rigged SVG or painted WebP poses.
 * @param {"sleepy"|"leap"|"joy"|"voice"|"reading"} [props.phase="joy"] - Current animation phase.
 * @param {boolean} [props.showBurst=false] - Show sunburst rays, fire aura, and twin shockwaves.
 */
export default function StreakLumiMascot({ mode = "svg", phase = "joy", showBurst = false }) {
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

  return (
    <div className={`aj-lumi-stage ${isFireActive ? "is-fire-active" : ""}`}>
      <div className={`aj-sunburst ${showBurst ? "is-lit" : ""}`} aria-hidden="true">
        <svg viewBox="0 0 240 240">
          <g transform="translate(120,120)" stroke="#ffc46b" strokeWidth="4" strokeLinecap="round" opacity="0.55">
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
        <svg viewBox="0 0 264 244" className="aj-lumi-svg" role="img" aria-label="Lumi lantern spirit with streak fire">
          <defs>
            <radialGradient id="ajStreakEmberHalo" cx="50%" cy="54%" r="50%">
              <stop offset="0%" stopColor="#fff3b0" stopOpacity="0.9" />
              <stop offset="42%" stopColor="#ff9f1c" stopOpacity="0.52" />
              <stop offset="76%" stopColor="#ff5400" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#ff5400" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="ajStreakFireOuter" x1="120" y1="204" x2="120" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff5400" />
              <stop offset="55%" stopColor="#ff8811" />
              <stop offset="100%" stopColor="#ffd166" />
            </linearGradient>
            <linearGradient id="ajStreakFireInner" x1="120" y1="200" x2="120" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ff9f1c" />
              <stop offset="60%" stopColor="#ffd166" />
              <stop offset="100%" stopColor="#fff8d6" />
            </linearGradient>
            <radialGradient id="ajStreakHaloGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff3b0" stopOpacity="0.98" />
              <stop offset="48%" stopColor="#ffd166" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#ff7a1a" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="ajStreakMochiGrad" cx="46%" cy="35%" r="68%">
              <stop offset="0%" stopColor="#fffdf6" />
              <stop offset="72%" stopColor="#f7efe0" />
              <stop offset="100%" stopColor="#e9dbc2" />
            </radialGradient>
            <linearGradient id="ajStreakSageGrad" x1="112" y1="38" x2="112" y2="96" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7fa88b" />
              <stop offset="100%" stopColor="#4e785c" />
            </linearGradient>
          </defs>

          {/* Outer Ember Glow Halo */}
          <ellipse
            cx="124"
            cy="134"
            rx="116"
            ry="104"
            fill="url(#ajStreakEmberHalo)"
            className={`aj-fire-halo ${isFireActive ? "is-roaring" : ""}`}
            aria-hidden="true"
          />

          {/* Layered Roaring SVG Fire Aura behind Lumi */}
          <g className={`aj-fire-aura ${isFireActive ? "is-roaring" : ""}`} aria-hidden="true">
            {/* Outer orange-red flame tongues */}
            <path
              className="aj-flame-tongue aj-flame-tongue--outer"
              d="M52 178 C32 146 38 106 62 84 C56 108 66 116 74 96 C72 64 96 34 122 20 C120 48 134 58 144 40 C158 58 176 74 176 104 C186 92 194 102 190 124 C206 144 198 178 174 196 C152 208 86 208 52 178 Z"
              fill="url(#ajStreakFireOuter)"
              opacity="0.88"
            />
            {/* Mid gold-amber flame tongues */}
            <path
              className="aj-flame-tongue aj-flame-tongue--mid"
              d="M64 182 C48 156 54 122 74 104 C72 124 82 128 88 110 C90 80 108 54 124 42 C126 66 138 72 146 58 C160 76 170 96 168 122 C178 114 184 126 178 146 C188 164 176 188 154 198 C130 206 86 202 64 182 Z"
              fill="url(#ajStreakFireInner)"
              opacity="0.82"
            />
            {/* Rising ember wisps */}
            <g className="aj-ember-wisps">
              <circle cx="56" cy="72" r="4" fill="#ffd166" className="aj-ember aj-ember--1" />
              <circle cx="182" cy="64" r="3.5" fill="#ff9f1c" className="aj-ember aj-ember--2" />
              <circle cx="94" cy="36" r="3" fill="#fff3b0" className="aj-ember aj-ember--3" />
              <circle cx="152" cy="32" r="3.2" fill="#ffd166" className="aj-ember aj-ember--4" />
              <circle cx="42" cy="116" r="2.8" fill="#ff7a1a" className="aj-ember aj-ember--5" />
            </g>
          </g>

          <ellipse cx="122" cy="210" rx="60" ry="11" fill="rgba(30,45,39,0.18)" />

          <g className={`aj-rig-root ${animClass}`} transform="translate(8, 10)">
            {/* Left Stubby Arm */}
            <g className={`aj-arm-left ${isCelebrating ? "is-up" : ""}`}>
              <path
                d="M68 128 C44 122 36 106 46 97 C55 90 68 102 78 118 Z"
                fill="url(#ajStreakMochiGrad)"
                stroke="#7a624d"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
            </g>

            {/* Right Arm + Wooden Stick + Glowing Paper Lantern */}
            <g className={`aj-arm-lantern ${isCelebrating ? "is-up" : ""}`}>
              <path d="M150 132 L188 60 C191 54 198 56 196 63" fill="none" stroke="#8a6244" strokeWidth="5.2" strokeLinecap="round" />
              <path
                d="M150 120 C166 116 172 128 158 138 C150 142 144 134 146 124 Z"
                fill="url(#ajStreakMochiGrad)"
                stroke="#7a624d"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />

              <g className={`aj-lantern-hang ${isLit ? "is-sway" : ""}`}>
                <circle cx="194" cy="96" r="50" fill="url(#ajStreakHaloGrad)" opacity={isLit ? 0.98 : 0.1} />
                <line x1="194" y1="62" x2="194" y2="75" stroke="#7a624d" strokeWidth="2.5" strokeLinecap="round" />
                <rect x="184" y="74" width="20" height="5" rx="2" fill="#8a6244" />
                <path
                  d="M181 79 L207 79 L212 98 L205 114 L183 114 L176 98 Z"
                  fill={isLit ? "#ffe694" : "#e8e0cf"}
                  stroke="#7a624d"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                <path d="M189 79 L186 98 L189 114 M199 79 L202 98 L199 114" fill="none" stroke="#8a6244" strokeWidth="1.5" opacity="0.55" />
                <rect x="185" y="114" width="18" height="4.5" rx="2" fill="#8a6244" />
                <g className={isLit ? "aj-flame-live" : ""} opacity={isLit ? 1 : 0.2}>
                  <path d="M194 83 C194 83 203 93 203 100 C203 105.5 199 110 194 110 C189 110 185 105.5 185 100 C185 93 194 83 194 83 Z" fill="#ff6b1a" />
                  <path d="M194 92 C194 92 198.5 96.5 198.5 101 C198.5 104 196.5 106.5 194 106.5 C191.5 106.5 189.5 104 189.5 101 C189.5 96.5 194 92 194 92 Z" fill="#fff8d6" />
                </g>
              </g>
            </g>

            {/* Plump Feet */}
            <ellipse cx="90" cy="186" rx="16" ry="11" fill="url(#ajStreakMochiGrad)" stroke="#7a624d" strokeWidth="3.2" />
            <g className={`aj-foot-right ${isCelebrating ? "is-kick" : ""}`}>
              <ellipse cx="140" cy="186" rx="16" ry="11" fill="url(#ajStreakMochiGrad)" stroke="#7a624d" strokeWidth="3.2" />
            </g>

            {/* Chubby Mochi Body */}
            <path
              d="M72 110 C70 84 86 72 114 72 C142 72 158 84 156 110 C164 130 168 152 162 170 C156 186 138 192 114 192 C90 192 72 186 66 170 C60 152 64 130 72 110 Z"
              fill="url(#ajStreakMochiGrad)"
              stroke="#7a624d"
              strokeWidth="3.4"
              strokeLinejoin="round"
            />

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

            {/* Wide Multi-Petal Sage Leaf Cap */}
            <g className={`aj-leaf-hat ${phase === "leap" ? "is-pop" : ""}`}>
              <path d="M114 50 C108 35 96 29 88 34 C91 45 102 51 114 50 Z" fill="#739e7f" stroke="#3c5e47" strokeWidth="2.8" strokeLinejoin="round" />
              <path d="M114 50 L121 36" fill="none" stroke="#3c5e47" strokeWidth="3.4" strokeLinecap="round" />
              <path
                d="M52 88 C62 60 88 48 114 48 C140 48 166 60 176 88 C160 84 148 92 134 83 C122 92 106 92 94 83 C80 92 68 84 52 88 Z"
                fill="url(#ajStreakSageGrad)"
                stroke="#3c5e47"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              <path d="M94 83 C102 64 114 48 114 48 C114 48 126 64 134 83 L114 91 Z" fill="#86b092" stroke="#3c5e47" strokeWidth="2.6" strokeLinejoin="round" />
              <path d="M114 49 L114 89 M86 58 L74 84 M142 58 L154 84" fill="none" stroke="#3c5e47" strokeWidth="1.8" opacity="0.55" strokeLinecap="round" />
            </g>
          </g>
        </svg>
      )}
    </div>
  );
}
