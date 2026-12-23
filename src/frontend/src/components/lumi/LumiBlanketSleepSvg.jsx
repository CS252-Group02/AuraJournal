import React from 'react';

/**
 * Cozy sleeping Lumi SVG: lying horizontally on a cream pillow,
 * tucked under a quilted sage-and-cream patchwork blanket with leaf cap peeking out,
 * peaceful closed eyes, gentle chest breathing, and drifting z Z z.
 */
export function LumiBlanketSleepSvg({
  size = 136,
  className = '',
  ariaLabel = 'Lumi sleeping peacefully under a cozy quilted blanket',
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 240"
      width={size}
      height={size}
      data-lumi-sleeping="true"
      className={`lumi-svg-mascot lumi-blanket-sleep-svg ${className}`.trim()}
      role="img"
      aria-label={ariaLabel}
    >
      <defs>
        <radialGradient id="lumi-blanket-mochi" cx="44%" cy="34%" r="68%">
          <stop offset="0%" stopColor="#fffdf6" />
          <stop offset="72%" stopColor="#f7efe0" />
          <stop offset="100%" stopColor="#e9dbc2" />
        </radialGradient>
        <linearGradient id="lumi-blanket-pillow" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fffdf8" />
          <stop offset="65%" stopColor="#f5ecda" />
          <stop offset="100%" stopColor="#e5d5ba" />
        </linearGradient>
        <radialGradient id="lumi-blanket-cheek" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f3b29b" stopOpacity="0.74" />
          <stop offset="68%" stopColor="#f3b29b" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#f3b29b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lumi-blanket-sage" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7fa88b" />
          <stop offset="100%" stopColor="#4e785c" />
        </linearGradient>
        <linearGradient id="lumi-blanket-sage-light" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#9cc0a4" />
          <stop offset="100%" stopColor="#6c9477" />
        </linearGradient>
        <linearGradient id="lumi-blanket-cuff" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fffdf7" />
          <stop offset="100%" stopColor="#efe2ca" />
        </linearGradient>
        <linearGradient id="lumi-blanket-shade" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="68%" stopColor="#3c5e47" stopOpacity="0" />
          <stop offset="100%" stopColor="#3c5e47" stopOpacity="0.22" />
        </linearGradient>
        <radialGradient id="lumi-blanket-ember" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffd166" stopOpacity="0.48" />
          <stop offset="65%" stopColor="#ff9f1c" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#ff9f1c" stopOpacity="0" />
        </radialGradient>
        <clipPath id="lumi-blanket-quilt-clip">
          <path d="M104 146 C126 126 164 127 186 145 C199 156 204 176 201 195 C199 201 189 202 175 201 C154 200 130 203 108 200 C97 198 95 182 99 162 Z" />
        </clipPath>
      </defs>

      {/* Cozy grounded shadow */}
      <ellipse cx="118" cy="206" rx="96" ry="11" fill="#8b7762" opacity="0.17" />

      {/* Quiet dimmed bedside wood lantern resting near foot of blanket */}
      <g className="lumi-blanket-lantern">
        <path
          d="M201 198 L205 145 C206 138 214 137 217 142"
          fill="none"
          stroke="#8a6244"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <circle className="lumi-blanket-ember" cx="215" cy="168" r="24" fill="url(#lumi-blanket-ember)" />
        <line x1="215" y1="143" x2="215" y2="152" stroke="#7a624d" strokeWidth="2" strokeLinecap="round" />
        <rect x="207" y="151" width="16" height="4.2" rx="2" fill="#8a6244" />
        <path
          d="M205 155.2 L225 155.2 L228 168 L223 181 L207 181 L202 168 Z"
          fill="#ece4d3"
          stroke="#7a624d"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path
          d="M211 155.2 L209 168 L211 181 M219 155.2 L221 168 L219 181"
          fill="none"
          stroke="#8a6244"
          strokeWidth="1.2"
          opacity="0.5"
        />
        <rect x="208" y="181" width="14" height="3.8" rx="1.8" fill="#8a6244" />
        <path
          className="lumi-blanket-ember-flame"
          d="M215 162 C215 162 219.5 167 219.5 171 C219.5 174 217.5 176 215 176 C212.5 176 210.5 174 210.5 171 C210.5 167 215 162 215 162 Z"
          fill="#ff9f43"
          opacity="0.4"
        />
      </g>

      {/* Plump cream pillow supporting Lumi's head */}
      <g className="lumi-blanket-pillow">
        <path
          d="M20 166 C18 150 32 143 58 145 C82 146 99 150 104 162 C108 175 103 196 89 200 C70 205 33 203 23 193 C17 187 21 174 20 166 Z"
          fill="url(#lumi-blanket-pillow)"
          stroke="#7a624d"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M27 156 C44 152 68 153 86 157"
          fill="none"
          stroke="#fffdf9"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.8"
        />
        <path
          d="M26 186 C42 193 66 194 84 191"
          fill="none"
          stroke="#d7c3a3"
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.7"
        />
      </g>

      {/* Lumi's sleeping mochi head resting horizontally on the pillow */}
      <g className="lumi-blanket-head">
        <ellipse
          cx="86"
          cy="167"
          rx="29"
          ry="26.5"
          transform="rotate(-6 86 167)"
          fill="url(#lumi-blanket-mochi)"
          stroke="#7a624d"
          strokeWidth="3.2"
        />
        {/* Soft rosy cheeks */}
        <ellipse cx="72" cy="171" rx="8.5" ry="5.2" fill="url(#lumi-blanket-cheek)" />
        <ellipse cx="101" cy="174" rx="8.5" ry="5.2" fill="url(#lumi-blanket-cheek)" />
        {/* Peaceful closed eyes */}
        <path
          d="M72 162 Q78 168 84 163"
          fill="none"
          stroke="#534133"
          strokeWidth="2.9"
          strokeLinecap="round"
        />
        <path
          d="M92 165 Q98 171 104 166"
          fill="none"
          stroke="#534133"
          strokeWidth="2.9"
          strokeLinecap="round"
        />
        {/* Contented tiny sleeping smile */}
        <path
          d="M84 174 Q87.5 177.5 91 174.5"
          fill="none"
          stroke="#534133"
          strokeWidth="2.3"
          strokeLinecap="round"
        />

        {/* Sage multi-petal leaf cap hugging the crown of Lumi's sleeping head */}
        <g className="lumi-blanket-cap">
          <g transform="translate(81 146) rotate(-14) scale(0.57) translate(-114 -84)">
            <path
              d="M114 49 C108 35 96 29 88 34 C91 45 102 51 114 49 Z"
              fill="#739e7f"
              stroke="#3c5e47"
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <path
              d="M114 49 L121 36"
              fill="none"
              stroke="#3c5e47"
              strokeWidth="3.1"
              strokeLinecap="round"
            />
            <path
              d="M60 88 C69 62 92 49 114 49 C136 49 159 62 168 88 C154 84 143 91 131 83 C121 91 107 91 97 83 C85 91 74 84 60 88 Z"
              fill="url(#lumi-blanket-sage)"
              stroke="#3c5e47"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M97 83 C104 65 114 49 114 49 C114 49 124 65 131 83 L114 90 Z"
              fill="url(#lumi-blanket-sage-light)"
              stroke="#3c5e47"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M114 50 L114 88 M88 59 L78 83 M140 59 L150 83"
              fill="none"
              stroke="#3c5e47"
              strokeWidth="1.6"
              opacity="0.5"
              strokeLinecap="round"
            />
          </g>
        </g>
      </g>

      {/* Rhythmic chest breathing blanket & tucked paw */}
      <g className="lumi-blanket-breathe">
        {/* Quilted sage-and-cream patchwork blanket */}
        <g clipPath="url(#lumi-blanket-quilt-clip)">
          <rect x="94" y="126" width="112" height="80" fill="#faf3e3" />
          {/* Top patchwork row */}
          <rect x="96" y="126" width="26" height="26" fill="#f9f2e1" />
          <rect x="122" y="126" width="26" height="26" fill="#8cb196" />
          <rect x="148" y="126" width="26" height="26" fill="#f0e3ca" />
          <rect x="174" y="126" width="30" height="26" fill="#6b9276" />
          {/* Middle patchwork row */}
          <rect x="96" y="152" width="26" height="25" fill="#7da488" />
          <rect x="122" y="152" width="26" height="25" fill="#fbf5e8" />
          <rect x="148" y="152" width="26" height="25" fill="#a2c1aa" />
          <rect x="174" y="152" width="30" height="25" fill="#f6ebd5" />
          {/* Bottom patchwork row */}
          <rect x="96" y="177" width="26" height="27" fill="#efe2c8" />
          <rect x="122" y="177" width="26" height="27" fill="#6c9377" />
          <rect x="148" y="177" width="26" height="27" fill="#faf3e3" />
          <rect x="174" y="177" width="30" height="27" fill="#92b59b" />
          {/* Quilted dashed stitch lines along patchwork seams */}
          <path
            d="M122 128 L122 202 M148 128 L148 202 M174 128 L174 202 M96 152 L204 152 M96 177 L204 177"
            fill="none"
            stroke="#486652"
            strokeWidth="1.4"
            strokeDasharray="3.5 3"
            opacity="0.58"
          />
          {/* Subtle quilt tack crosses */}
          <path
            d="M120 150 L124 154 M124 150 L120 154 M146 150 L150 154 M150 150 L146 154 M172 150 L176 154 M176 150 L172 154 M120 175 L124 179 M124 175 L120 179 M146 175 L150 179 M150 175 L146 179 M172 175 L176 179 M176 175 L172 179"
            fill="none"
            stroke="#3f5d49"
            strokeWidth="1.2"
            opacity="0.6"
          />
          {/* Soft 3D shading over blanket dome */}
          <rect x="94" y="126" width="112" height="80" fill="url(#lumi-blanket-shade)" />
        </g>

        {/* Blanket outer contour */}
        <path
          d="M104 146 C126 126 164 127 186 145 C199 156 204 176 201 195 C199 201 189 202 175 201 C154 200 130 203 108 200 C97 198 95 182 99 162 Z"
          fill="none"
          stroke="#526c59"
          strokeWidth="3"
          strokeLinejoin="round"
        />

        {/* Folded cream blanket cuff tucked under chin */}
        <path
          d="M99 146 C105 140 116 142 119 151 C123 165 121 185 114 198 C108 202 98 199 95 191 C92 177 94 157 99 146 Z"
          fill="url(#lumi-blanket-cuff)"
          stroke="#7a624d"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />

        {/* Stubby cream-mochi paw resting cozily over the folded cuff */}
        <path
          d="M95 178 C104 172 118 174 118 183 C118 191 106 194 96 189 Z"
          fill="url(#lumi-blanket-mochi)"
          stroke="#7a624d"
          strokeWidth="2.9"
          strokeLinejoin="round"
        />
      </g>

      {/* Drifting z Z z */}
      <text
        x="108"
        y="122"
        fontFamily="Georgia, serif"
        fontStyle="italic"
        fontSize="16"
        fill="#7f9486"
        className="lumi-sleep-z lumi-sleep-z1"
      >
        z
      </text>
      <text
        x="128"
        y="98"
        fontFamily="Georgia, serif"
        fontStyle="italic"
        fontWeight="600"
        fontSize="22"
        fill="#6e8676"
        className="lumi-sleep-z lumi-sleep-z2"
      >
        Z
      </text>
      <text
        x="150"
        y="76"
        fontFamily="Georgia, serif"
        fontStyle="italic"
        fontSize="15"
        fill="#8ca093"
        className="lumi-sleep-z lumi-sleep-z3"
      >
        z
      </text>
    </svg>
  );
}

export default LumiBlanketSleepSvg;
