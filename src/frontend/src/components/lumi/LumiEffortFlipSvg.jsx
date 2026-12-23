import React from 'react';

/**
 * Expressive grimacing Lumi SVG braced to heave/push a heavy book page edge.
 * Base orientation (`side="right"`) faces left to push the right page inward;
 * `side="left"` mirrors cleanly horizontally to push the left page inward.
 */
export function LumiEffortFlipSvg({
  side = 'right',
  size = 136,
  className = '',
  ariaLabel,
}) {
  const flipSide = side === 'left' ? 'left' : 'right';
  const label = ariaLabel
    ?? (flipSide === 'right'
      ? 'Lumi straining to flip the right page forward'
      : 'Lumi straining to flip the left page back');

  const artwork = (
    <>
      {/* Grounded contact shadow & heel traction scuffs */}
      <ellipse cx="128" cy="206" rx="64" ry="10" fill="#8b7762" opacity="0.18" />
      <path
        d="M64 203 L74 201 M168 202 L180 205 M172 197 L183 199"
        fill="none"
        stroke="#8a745f"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.55"
      />

      {/* Wood lantern slung behind Lumi's back so both arms are free to push */}
      <g className="lumi-effort-lantern">
        <path
          d="M150 154 L203 94 C207 90 213 92 211 98"
          fill="none"
          stroke="#8a6244"
          strokeWidth="4.8"
          strokeLinecap="round"
        />
        <circle cx="206" cy="130" r="32" fill="url(#lumi-effort-halo)" opacity="0.82" />
        <line x1="206" y1="98" x2="206" y2="112" stroke="#7a624d" strokeWidth="2.3" strokeLinecap="round" />
        <rect x="197" y="111" width="18" height="4.8" rx="2" fill="#8a6244" />
        <path
          d="M194 115.8 L218 115.8 L222 131 L216 146 L196 146 L190 131 Z"
          fill="#ffe28a"
          stroke="#7a624d"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <path
          d="M201 115.8 L199 131 L201 146 M211 115.8 L213 131 L211 146"
          fill="none"
          stroke="#8a6244"
          strokeWidth="1.4"
          opacity="0.55"
        />
        <rect x="198" y="146" width="16" height="4.2" rx="2" fill="#8a6244" />
        <path
          d="M206 121 C206 121 213 129 213 135 C213 139.5 210 142.5 206 142.5 C202 142.5 199 139.5 199 135 C199 129 206 121 206 121 Z"
          fill="#ff7a1a"
        />
        <path
          d="M206 129 C206 129 209.5 133 209.5 136.5 C209.5 139 208 140.5 206 140.5 C204 140.5 202.5 139 202.5 136.5 C202.5 133 206 129 206 129 Z"
          fill="#fff3b0"
        />
      </g>

      {/* Dug-in heels braced firmly against the desk */}
      <g className="lumi-effort-feet">
        <ellipse
          cx="92"
          cy="195"
          rx="16.5"
          ry="10.5"
          transform="rotate(14 92 195)"
          fill="url(#lumi-effort-mochi)"
          stroke="#7a624d"
          strokeWidth="3.2"
        />
        <ellipse
          cx="154"
          cy="193"
          rx="16.5"
          ry="10.5"
          transform="rotate(-24 154 193)"
          fill="url(#lumi-effort-mochi)"
          stroke="#7a624d"
          strokeWidth="3.2"
        />
      </g>

      {/* Forward-leaning pushing rig */}
      <g transform="rotate(-10 120 156)">
        {/* Far stubby arm braced forward against heavy page edge */}
        <path
          d="M84 128 C58 124 38 122 28 128 C22 132 24 143 35 145 C52 148 70 146 86 142 Z"
          fill="url(#lumi-effort-mochi)"
          stroke="#7a624d"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />

        {/* Chubby cream-mochi body leaning into the heave */}
        <path
          d="M78 110 C75 84 92 72 120 72 C148 72 164 84 162 110 C172 130 175 154 166 174 C158 190 140 196 118 196 C94 196 76 189 70 172 C64 154 68 130 78 110 Z"
          fill="url(#lumi-effort-mochi)"
          stroke="#7a624d"
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M82 170 C94 188 144 188 156 170"
          fill="none"
          stroke="#e2ceb0"
          strokeWidth="5"
          strokeLinecap="round"
          opacity="0.45"
        />

        {/* Intense effort rosy cheeks */}
        <ellipse cx="83" cy="130" rx="12.5" ry="7.8" fill="url(#lumi-effort-blush)" />
        <ellipse cx="131" cy="130" rx="12.5" ry="7.8" fill="url(#lumi-effort-blush)" />
        <path
          d="M78 131 L81 128 M84 132 L87 129 M126 131 L129 128 M132 132 L135 129"
          fill="none"
          stroke="#d96a57"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.65"
        />

        {/* Grimace face: scrunched > < straining eyes + wavy gritted-effort mouth */}
        <g className="lumi-effort-face">
          {/* Furrowed strain brows */}
          <path
            d="M81 104 L95 109 M131 104 L117 109"
            fill="none"
            stroke="#534133"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Left straining > eye */}
          <path
            d="M82 112 L96 119 L82 126"
            fill="none"
            stroke="#46362a"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Right straining < eye */}
          <path
            d="M130 112 L116 119 L130 126"
            fill="none"
            stroke="#46362a"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Wavy gritted-effort mouth */}
          <path
            d="M92 132 Q98 128 106 132 Q114 136 120 131 C122 138 117 143 106 143 C95 143 90 138 92 132 Z"
            fill="#fffdf7"
            stroke="#534133"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path
            d="M93 136.5 Q97.5 133.5 102 136.5 T111 136.5 T119 135.5"
            fill="none"
            stroke="#534133"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </g>

        {/* Near stubby arm braced forward pushing the page edge */}
        <path
          d="M98 144 C70 142 44 140 31 146 C23 150 26 162 40 164 C62 166 86 163 104 157 Z"
          fill="url(#lumi-effort-mochi)"
          stroke="#7a624d"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />

        {/* Subtle effort push marks right at Lumi's braced palms */}
        <path
          d="M19 124 C15 130 15 138 19 144 M17 150 C14 155 15 161 19 165"
          fill="none"
          stroke="#8a745f"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.6"
        />

        {/* Wide multi-petal sage leaf cap */}
        <g transform="rotate(6 118 80)">
          <path
            d="M118 48 C112 33 99 27 91 32 C94 44 106 50 118 48 Z"
            fill="#739e7f"
            stroke="#3c5e47"
            strokeWidth="2.7"
            strokeLinejoin="round"
          />
          <path
            d="M118 48 L125 34"
            fill="none"
            stroke="#3c5e47"
            strokeWidth="3.3"
            strokeLinecap="round"
          />
          <path
            d="M56 88 C66 60 92 48 118 48 C144 48 170 60 180 88 C164 84 152 92 138 83 C126 92 110 92 98 83 C84 92 72 84 56 88 Z"
            fill="url(#lumi-effort-sage)"
            stroke="#3c5e47"
            strokeWidth="3.1"
            strokeLinejoin="round"
          />
          <path
            d="M98 83 C106 64 118 48 118 48 C118 48 130 64 138 83 L118 91 Z"
            fill="url(#lumi-effort-sage-light)"
            stroke="#3c5e47"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M118 49 L118 89 M90 58 L78 84 M146 58 L158 84"
            fill="none"
            stroke="#3c5e47"
            strokeWidth="1.7"
            opacity="0.52"
            strokeLinecap="round"
          />
        </g>

        {/* Animated blue effort sweat drop */}
        <g className="lumi-effort-sweat">
          <path
            d="M148 92 C148 92 157 104 157 111 C157 116 153 120 148 120 C143 120 139 116 139 111 C139 104 148 92 148 92 Z"
            fill="#84cff7"
            stroke="#3b82b5"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <ellipse cx="145.5" cy="109" rx="2.1" ry="4" transform="rotate(-14 145.5 109)" fill="#f0faff" opacity="0.88" />
        </g>
      </g>
    </>
  );

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 240"
      width={size}
      height={size}
      data-flip-side={flipSide}
      className={`lumi-svg-mascot lumi-effort-svg ${className}`.trim()}
      role="img"
      aria-label={label}
    >
      <defs>
        <radialGradient id="lumi-effort-mochi" cx="46%" cy="35%" r="68%">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="72%" stopColor="#f7efe0" />
          <stop offset="100%" stopColor="#e9dbc2" />
        </radialGradient>
        <radialGradient id="lumi-effort-blush" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ef8972" stopOpacity="0.85" />
          <stop offset="68%" stopColor="#f3a691" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#f3a691" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lumi-effort-sage" x1="118" y1="42" x2="118" y2="94" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7fa88b" />
          <stop offset="100%" stopColor="#4e785c" />
        </linearGradient>
        <linearGradient id="lumi-effort-sage-light" x1="118" y1="48" x2="118" y2="92" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9cc0a4" />
          <stop offset="100%" stopColor="#6c9477" />
        </linearGradient>
        <radialGradient id="lumi-effort-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd166" stopOpacity="0.92" />
          <stop offset="55%" stopColor="#ff9f1c" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#ff9f1c" stopOpacity="0" />
        </radialGradient>
      </defs>

      {flipSide === 'left' ? (
        <g transform="translate(240 0) scale(-1 1)">{artwork}</g>
      ) : (
        artwork
      )}
    </svg>
  );
}

export default LumiEffortFlipSvg;
