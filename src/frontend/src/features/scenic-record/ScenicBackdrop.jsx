import React, { useEffect, useState } from 'react';
import { DEFAULT_SCENIC_THEME_ID, getScenicTheme } from './scenicThemes.js';

const DESKTOP_VIEWBOX = '0 0 1600 900';
const MOBILE_VIEWBOX_BY_THEME = {
  fishing: '770 110 560 980',
  'rainy-forest': '900 100 580 1000',
  campfire: '790 110 560 980',
};

function LumiLeafCap({ prefix, transform = '', isRecording = false }) {
  return (
    <g transform={transform}>
      <g className={`scenic-lumi-cap${isRecording ? ' scenic-lumi-cap--attentive' : ''}`}>
        <path
          d="M-1 -44 C-7 -58 -19 -64 -27 -59 C-23 -48 -12 -43 -1 -44 Z"
          fill={`url(#${prefix}-cap-light)`}
          stroke="#3f5d49"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M-21 -56 Q-11 -51 -2 -45"
          fill="none"
          stroke="#3f5d49"
          strokeWidth="1.4"
          opacity="0.55"
          strokeLinecap="round"
        />
        <path
          d="M-1 -44 C1 -52 4 -58 8 -60 C11 -57 9 -50 4 -44 Z"
          fill={`url(#${prefix}-cap-dark)`}
          stroke="#3f5d49"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M-54 -4 Q0 8 54 -4 L47 -12 L-47 -12 Z"
          fill="#446850"
          stroke="#3f5d49"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M0 -44 C-26 -38 -45 -24 -56 -5 C-43 -3 -32 -6 -23 -12 Z"
          fill={`url(#${prefix}-cap-dark)`}
          stroke="#3f5d49"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M0 -44 C26 -38 45 -24 56 -5 C43 -3 32 -6 23 -12 Z"
          fill={`url(#${prefix}-cap-dark)`}
          stroke="#3f5d49"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M0 -44 C-18 -33 -33 -18 -38 -4 C-25 -3 -14 -7 -6 -12 Z"
          fill={`url(#${prefix}-cap-mid)`}
          stroke="#3f5d49"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M0 -44 C18 -33 33 -18 38 -4 C25 -3 14 -7 6 -12 Z"
          fill={`url(#${prefix}-cap-mid)`}
          stroke="#3f5d49"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M0 -44 C-11 -30 -19 -17 -20 -6 L0 2 L20 -6 C19 -17 11 -30 0 -44 Z"
          fill={`url(#${prefix}-cap-light)`}
          stroke="#3f5d49"
          strokeWidth="2.3"
          strokeLinejoin="round"
        />
        <path
          d="M0 -42 L0 0 M0 -28 L-10 -19 M0 -28 L10 -19 M0 -16 L-12 -8 M0 -16 L12 -8"
          fill="none"
          stroke="#3f5d49"
          strokeWidth="1.25"
          opacity="0.48"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

function LumiFace({ prefix, isRecording = false, offsetX = 0 }) {
  return (
    <g transform={offsetX ? `translate(${offsetX} 0)` : undefined}>
      <ellipse cx="-24" cy="3" rx={isRecording ? 11.2 : 10} ry={isRecording ? 7.2 : 6.5} fill={`url(#${prefix}-cheek)`} />
      <ellipse cx="22" cy="3" rx={isRecording ? 11.2 : 10} ry={isRecording ? 7.2 : 6.5} fill={`url(#${prefix}-cheek)`} />
      {isRecording ? (
        <g data-scenic-part="lumi-listening-face" className="scenic-lumi-listening-face">
          {/* Attentive raised brows */}
          <path d="M-21 -12 Q-14 -16 -8 -12" fill="none" stroke="#534031" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M7 -12 Q14 -16 20 -12" fill="none" stroke="#534031" strokeWidth="2.1" strokeLinecap="round" />
          {/* Bright wide listening eyes with catchlights */}
          <g className="scenic-lumi-eyes scenic-lumi-eyes--listening">
            <circle cx="-14" cy="-3" r="4.8" fill="#4c3a2c" />
            <circle cx="14" cy="-3" r="4.8" fill="#4c3a2c" />
            <circle cx="-15.4" cy="-4.6" r="1.6" fill="#fffdf8" />
            <circle cx="12.6" cy="-4.6" r="1.6" fill="#fffdf8" />
            <circle cx="-12.5" cy="-1.5" r="0.8" fill="#fffdf8" opacity="0.85" />
            <circle cx="15.5" cy="-1.5" r="0.8" fill="#fffdf8" opacity="0.85" />
          </g>
          {/* Happy attentive smile */}
          <path d="M-6 7 Q0 13 6 7" fill="none" stroke="#534031" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      ) : (
        <g data-scenic-part="lumi-idle-face" className="scenic-lumi-idle-face">
          {/* Cozy blinking idle eyes */}
          <g className="scenic-lumi-eyes scenic-lumi-eyes--idle">
            <circle cx="-14" cy="-3" r="3.6" fill="#4c3a2c" />
            <circle cx="14" cy="-3" r="3.6" fill="#4c3a2c" />
            <circle cx="-15.2" cy="-4.2" r="1.15" fill="#fffdf8" />
            <circle cx="12.8" cy="-4.2" r="1.15" fill="#fffdf8" />
          </g>
          <path d="M-5.5 6 Q0 10.5 5.5 6" fill="none" stroke="#534031" strokeWidth="2.3" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

function LumiListeningWaves() {
  return (
    <g data-scenic-part="listening-waves" className="scenic-listening-waves" fill="none" strokeLinecap="round">
      <path className="scenic-wave scenic-wave--1" d="M-62 -28 C-74 -12 -74 12 -62 28" stroke="#fff3c4" strokeWidth="2.6" />
      <path className="scenic-wave scenic-wave--2" d="M-76 -40 C-92 -18 -92 18 -76 40" stroke="#ffe18c" strokeWidth="2.2" />
      <path className="scenic-wave scenic-wave--1" d="M62 -28 C74 -12 74 12 62 28" stroke="#fff3c4" strokeWidth="2.6" />
      <path className="scenic-wave scenic-wave--2" d="M76 -40 C92 -18 92 18 76 40" stroke="#ffe18c" strokeWidth="2.2" />
    </g>
  );
}

function LumiIdleSparkles() {
  return (
    <g data-scenic-part="idle-sparkles" className="scenic-idle-sparkles">
      <path className="scenic-idle-sparkle scenic-idle-sparkle--1" d="M-58 -58 Q-58 -51 -51 -51 Q-58 -51 -58 -44 Q-58 -51 -65 -51 Q-58 -51 -58 -58 Z" fill="#fff3bd" />
      <circle className="scenic-idle-sparkle scenic-idle-sparkle--2" cx="56" cy="-54" r="2.8" fill="#ffe694" />
      <text className="scenic-idle-sparkle scenic-idle-sparkle--3" x="48" y="-20" fontSize="16" fontFamily="Georgia, serif" fill="#fff3bd">♪</text>
    </g>
  );
}

function LumiLantern({ prefix, x = 0, y = 0, scale = 1, isRecording = false, partName = 'lumi-lantern' }) {
  return (
    <g
      data-scenic-part={partName}
      className={`scenic-lantern${isRecording ? ' is-recording' : ''}`}
      transform={`translate(${x} ${y}) scale(${scale})`}
    >
      <circle
        className="scenic-lantern-halo"
        cx="0"
        cy="20"
        r={isRecording ? 76 : 58}
        fill={`url(#${prefix}-lantern-halo)`}
      />
      <path d="M-7 -4 C-8 -18 8 -18 7 -4" fill="none" stroke="#5f432d" strokeWidth="2.4" />
      <rect x="-13" y="-5" width="26" height="6" rx="2.8" fill="#8b6343" stroke="#533925" strokeWidth="2.2" />
      <path
        d="M-15 1 L15 1 L19.5 19 L14 38 L-14 38 L-19.5 19 Z"
        fill={`url(#${prefix}-lantern-glass)`}
        stroke="#5f432d"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M-7 1 L-10 19 L-7 38 M7 1 L10 19 L7 38"
        fill="none"
        stroke="#8b6343"
        strokeWidth="1.5"
        opacity="0.55"
      />
      <rect x="-13" y="38" width="26" height="5.5" rx="2.4" fill="#8b6343" stroke="#533925" strokeWidth="2.2" />
      <g className="scenic-lantern-flame">
        <path
          d="M0 9 C0 9 8.5 18 8 26 C7.5 32 4.2 34.5 0 34.5 C-4.2 34.5 -7.5 32 -8 26 C-8.5 18 0 9 0 9 Z"
          fill="#ff8d24"
        />
        <path
          d="M0 17 C0 17 4.4 22.5 4.2 27.5 C4 30.8 2.2 32.5 0 32.5 C-2.2 32.5 -4 30.8 -4.2 27.5 C-4.4 22.5 0 17 0 17 Z"
          fill="#fff5c0"
        />
      </g>
    </g>
  );
}

function SharedLumiDefs({ prefix }) {
  return (
    <>
      <radialGradient id={`${prefix}-mochi`} cx="44%" cy="32%" r="68%">
        <stop offset="0%" stopColor="#fffdf8" />
        <stop offset="68%" stopColor="#f9f1e2" />
        <stop offset="100%" stopColor="#ead9be" />
      </radialGradient>
      <radialGradient id={`${prefix}-cheek`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#f1a68d" stopOpacity="0.72" />
        <stop offset="65%" stopColor="#f1a68d" stopOpacity="0.28" />
        <stop offset="100%" stopColor="#f1a68d" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${prefix}-cap-dark`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#769d81" />
        <stop offset="100%" stopColor="#4c7258" />
      </linearGradient>
      <linearGradient id={`${prefix}-cap-mid`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#8bb194" />
        <stop offset="100%" stopColor="#5d8569" />
      </linearGradient>
      <linearGradient id={`${prefix}-cap-light`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#9cc0a4" />
        <stop offset="100%" stopColor="#70977b" />
      </linearGradient>
      <radialGradient id={`${prefix}-lantern-halo`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffe794" stopOpacity="0.92" />
        <stop offset="48%" stopColor="#ffb342" stopOpacity="0.34" />
        <stop offset="100%" stopColor="#ff9a2e" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${prefix}-lantern-glass`} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#fff3bf" />
        <stop offset="55%" stopColor="#ffd166" />
        <stop offset="100%" stopColor="#f5a536" />
      </linearGradient>
    </>
  );
}

function FishingScene({ isRecording }) {
  const prefix = 'scenic-fishing';

  return (
    <>
      <defs>
        <SharedLumiDefs prefix={prefix} />
        <linearGradient id={`${prefix}-sky`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#7aa6b8" />
          <stop offset="30%" stopColor="#c7bfa8" />
          <stop offset="65%" stopColor="#f2c48c" />
          <stop offset="100%" stopColor="#fae0ab" />
        </linearGradient>
        <radialGradient id={`${prefix}-sun`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff9df" stopOpacity="0.98" />
          <stop offset="32%" stopColor="#ffe099" stopOpacity="0.78" />
          <stop offset="72%" stopColor="#f6b974" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#f6b974" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${prefix}-sunbeam`} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#fff6d6" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#ffe2a8" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${prefix}-lake`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#e8c38c" />
          <stop offset="18%" stopColor="#8ba99f" />
          <stop offset="54%" stopColor="#467375" />
          <stop offset="100%" stopColor="#214249" />
        </linearGradient>
        <linearGradient id={`${prefix}-sun-reflect`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fff3c4" stopOpacity="0.72" />
          <stop offset="52%" stopColor="#f7cf86" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#f7cf86" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${prefix}-plank-top`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#b98a5b" />
          <stop offset="52%" stopColor="#9c6e44" />
          <stop offset="100%" stopColor="#7f5633" />
        </linearGradient>
        <linearGradient id={`${prefix}-plank-alt`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#aa7b4f" />
          <stop offset="100%" stopColor="#774e2d" />
        </linearGradient>
        <linearGradient id={`${prefix}-plank-side`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#6c472a" />
          <stop offset="100%" stopColor="#462d1a" />
        </linearGradient>
        <linearGradient id={`${prefix}-bamboo`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d9b26f" />
          <stop offset="100%" stopColor="#8d6833" />
        </linearGradient>
      </defs>

      {/* Golden-hour sky */}
      <rect width="1600" height="440" fill={`url(#${prefix}-sky)`} />

      {/* Low golden sun & gentle sunbeams */}
      <g className="scenic-sun-group">
        <circle cx="460" cy="340" r="240" fill={`url(#${prefix}-sun)`} />
        <circle cx="460" cy="340" r="56" fill="#fff7da" opacity="0.92" />
        <polygon points="460,340 160,0 320,0" fill={`url(#${prefix}-sunbeam)`} className="scenic-sunbeam" />
        <polygon points="460,340 520,0 710,0" fill={`url(#${prefix}-sunbeam)`} className="scenic-sunbeam scenic-sunbeam--alt" />
        <polygon points="460,340 830,0 1010,0" fill={`url(#${prefix}-sunbeam)`} className="scenic-sunbeam" />
      </g>

      {/* Drifting golden-hour clouds */}
      <g className="scenic-cloud scenic-cloud--slow" opacity="0.88">
        <path
          d="M120 158 Q154 128 204 138 Q238 110 294 124 Q338 118 364 148 Q392 152 396 172 L106 172 Q96 160 120 158 Z"
          fill="#fff1d8"
        />
        <path
          d="M112 172 L394 172 Q370 182 250 182 Q145 182 112 172 Z"
          fill="#e8b891"
          opacity="0.55"
        />
      </g>
      <g className="scenic-cloud scenic-cloud--mid" opacity="0.82">
        <path
          d="M840 122 Q872 96 924 108 Q964 78 1024 96 Q1068 92 1094 120 Q1122 124 1126 144 L824 144 Q814 130 840 122 Z"
          fill="#fff2db"
        />
        <path
          d="M830 144 L1122 144 Q1086 153 975 153 Q868 153 830 144 Z"
          fill="#e2b48d"
          opacity="0.5"
        />
      </g>
      <g className="scenic-cloud scenic-cloud--far" opacity="0.7">
        <path
          d="M1210 198 Q1238 178 1282 186 Q1316 168 1362 182 Q1398 182 1412 204 L1198 204 Z"
          fill="#fde9ca"
        />
      </g>

      {/* Distant forested hills */}
      <path
        d="M0 402 Q170 318 350 356 Q560 398 760 342 Q990 278 1220 338 Q1420 388 1600 326 L1600 442 L0 442 Z"
        fill="#7f968f"
        opacity="0.72"
      />
      <path
        d="M0 416 Q210 346 430 382 Q690 424 950 364 Q1210 304 1460 366 L1600 382 L1600 442 L0 442 Z"
        fill="#597a71"
      />
      <path
        d="M0 434 Q160 384 310 410 Q520 440 760 404 Q1040 366 1300 402 Q1470 422 1600 390 L1600 446 L0 446 Z"
        fill="#3d6157"
      />

      {/* Shimmering lake water */}
      <rect y="434" width="1600" height="466" fill={`url(#${prefix}-lake)`} />

      {/* Warm golden reflection column on lake */}
      <ellipse cx="465" cy="545" rx="185" ry="118" fill={`url(#${prefix}-sun-reflect)`} />

      {/* Gentle horizontal sunlight ripples */}
      <g className="scenic-water-ripples" stroke="#fff2c9" strokeLinecap="round" opacity="0.62">
        <line className="scenic-ripple scenic-ripple--a" x1="355" y1="464" x2="565" y2="464" strokeWidth="3.5" />
        <line className="scenic-ripple scenic-ripple--b" x1="392" y1="486" x2="540" y2="486" strokeWidth="3" />
        <line className="scenic-ripple scenic-ripple--a" x1="330" y1="514" x2="588" y2="514" strokeWidth="2.8" />
        <line className="scenic-ripple scenic-ripple--c" x1="418" y1="544" x2="545" y2="544" strokeWidth="2.6" />
        <line className="scenic-ripple scenic-ripple--b" x1="365" y1="578" x2="518" y2="578" strokeWidth="2.2" opacity="0.7" />
        <line className="scenic-ripple scenic-ripple--c" x1="210" y1="528" x2="310" y2="528" strokeWidth="2" opacity="0.45" />
        <line className="scenic-ripple scenic-ripple--a" x1="820" y1="482" x2="945" y2="482" strokeWidth="2" opacity="0.4" />
        <line className="scenic-ripple scenic-ripple--b" x1="1150" y1="470" x2="1270" y2="470" strokeWidth="2" opacity="0.38" />
      </g>

      {/* Lily pads and blossom in calm water */}
      <g data-scenic-part="lily-pads" className="scenic-lily-group">
        <g transform="translate(278 608)">
          <path d="M0 0 L34 -6 A36 14 0 1 1 28 -11 Z" fill="#4f8161" stroke="#31543f" strokeWidth="2" />
          <path d="M-24 2 L0 0" stroke="#76a883" strokeWidth="1.4" opacity="0.6" />
        </g>
        <g transform="translate(362 634)">
          <path d="M0 0 L28 -5 A30 11 0 1 1 22 -9 Z" fill="#5d906d" stroke="#31543f" strokeWidth="1.8" />
          {/* Soft cream water-lily blossom */}
          <path d="M-12 -4 Q-4 -20 0 -6 Q4 -20 12 -4 Q5 -10 0 -3 Q-5 -10 -12 -4 Z" fill="#fff5e4" stroke="#d49e8d" strokeWidth="1.3" />
          <circle cx="0" cy="-6" r="3" fill="#f5c35e" />
        </g>
        <g transform="translate(432 598) scale(0.75)">
          <path d="M0 0 L26 -4 A28 10 0 1 1 21 -8 Z" fill="#477457" stroke="#2d4c39" strokeWidth="1.8" />
        </g>
      </g>

      {/* Lush lakeside pine & swaying willow trees framing banks */}
      <g data-scenic-part="lakeside-trees">
        {/* Left pine & weeping willow bank */}
        <path d="M0 420 Q118 424 195 456 L145 486 L0 488 Z" fill="#2d4f43" />
        <g className="scenic-foliage-sway scenic-foliage-sway--left">
          <path d="M76 445 L76 230" stroke="#4f3b2b" strokeWidth="12" strokeLinecap="round" />
          <path d="M76 248 Q128 214 194 238 Q162 288 182 365" fill="none" stroke="#3f6b53" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
          <ellipse cx="62" cy="242" rx="92" ry="64" fill="#3a6650" />
          <ellipse cx="132" cy="264" rx="78" ry="52" fill="#4c7d61" />
          <ellipse cx="28" cy="272" rx="74" ry="58" fill="#2e5442" />
          {/* Hanging willow fronds */}
          <path d="M126 292 Q132 356 122 414 M154 286 Q164 348 152 406 M182 290 Q192 344 180 392 M96 296 Q98 358 88 418" fill="none" stroke="#5e906e" strokeWidth="4.2" strokeLinecap="round" opacity="0.82" />
        </g>

        {/* Right shoreline pines */}
        <path d="M1370 448 Q1475 418 1600 424 L1600 486 L1390 482 Z" fill="#29483e" />
        <g className="scenic-foliage-sway scenic-foliage-sway--right">
          <polygon points="1455,235 1402,374 1508,374" fill="#2e5245" />
          <polygon points="1455,286 1392,438 1518,438" fill="#244338" />
          <polygon points="1548,186 1482,356 1614,356" fill="#365e4d" />
          <polygon points="1548,252 1474,444 1622,444" fill="#294a3d" />
        </g>
      </g>

      {/* Reflections of wooden pier pilings in lake */}
      <g opacity="0.34" fill="#182e33">
        <rect x="858" y="704" width="22" height="106" rx="4" />
        <rect x="1076" y="756" width="26" height="114" rx="4" />
        <rect x="1330" y="810" width="30" height="90" rx="4" />
      </g>

      {/* Foreground weathered wooden plank pier / boardwalk extending over the water */}
      <g data-scenic-part="wooden-pier" className="scenic-pier">
        {/* Support pilings dipping into water */}
        <rect x="854" y="596" width="28" height="122" rx="4" fill="#5e3e24" stroke="#3c2615" strokeWidth="2.4" />
        <ellipse cx="868" cy="718" rx="22" ry="5" fill="none" stroke="#a6c7c2" strokeWidth="1.6" opacity="0.45" />
        <rect x="1072" y="638" width="30" height="130" rx="4" fill="#583920" stroke="#3c2615" strokeWidth="2.4" />
        <ellipse cx="1087" cy="768" rx="25" ry="5.5" fill="none" stroke="#a6c7c2" strokeWidth="1.6" opacity="0.42" />
        <rect x="1326" y="684" width="34" height="136" rx="4" fill="#4e321c" stroke="#3c2615" strokeWidth="2.4" />
        <ellipse cx="1343" cy="820" rx="28" ry="6" fill="none" stroke="#a6c7c2" strokeWidth="1.6" opacity="0.38" />

        {/* Pier underside skirt & framing beam */}
        <polygon
          points="830,598 1600,742 1600,784 830,624"
          fill={`url(#${prefix}-plank-side)`}
          stroke="#3c2615"
          strokeWidth="2.4"
        />

        {/* Individual weathered planks in clean perspective */}
        <polygon points="865,558 946,565 915,614 830,598" fill={`url(#${prefix}-plank-top)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="946,565 1027,572 999,630 915,614" fill={`url(#${prefix}-plank-alt)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1027,572 1108,579 1084,646 999,630" fill={`url(#${prefix}-plank-top)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1108,579 1188,586 1169,661 1084,646" fill={`url(#${prefix}-plank-alt)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1188,586 1269,593 1254,677 1169,661" fill={`url(#${prefix}-plank-top)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1269,593 1357,601 1346,694 1254,677" fill={`url(#${prefix}-plank-alt)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1357,601 1438,608 1431,710 1346,694" fill={`url(#${prefix}-plank-top)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1438,608 1519,615 1515,726 1431,710" fill={`url(#${prefix}-plank-alt)`} stroke="#4b301b" strokeWidth="2.2" />
        <polygon points="1519,615 1600,622 1600,742 1515,726" fill={`url(#${prefix}-plank-top)`} stroke="#4b301b" strokeWidth="2.2" />

        {/* Wood grain & golden rim highlights on planks */}
        <g stroke="#d5a672" strokeWidth="1.5" opacity="0.46" strokeLinecap="round">
          <line x1="874" y1="590" x2="904" y2="572" />
          <line x1="952" y1="606" x2="984" y2="584" />
          <line x1="1036" y1="622" x2="1068" y2="594" />
          <line x1="1122" y1="638" x2="1152" y2="606" />
          <line x1="1210" y1="654" x2="1238" y2="618" />
          <line x1="1300" y1="670" x2="1328" y2="630" />
          <line x1="1392" y1="686" x2="1418" y2="642" />
          <line x1="1480" y1="702" x2="1504" y2="652" />
        </g>

        {/* Weathered nail heads along plank edges */}
        <g fill="#422a18" opacity="0.72">
          <circle cx="888" cy="602" r="2.2" />
          <circle cx="972" cy="618" r="2.2" />
          <circle cx="1056" cy="634" r="2.2" />
          <circle cx="1142" cy="650" r="2.2" />
          <circle cx="1228" cy="666" r="2.2" />
          <circle cx="1316" cy="682" r="2.2" />
        </g>

        {/* Side wooden bollard post near pier edge */}
        <rect x="1232" y="514" width="26" height="90" rx="4" fill="#6f4a2b" stroke="#3c2615" strokeWidth="2.4" />
        <ellipse cx="1245" cy="514" rx="13" ry="4.5" fill="#aa7d51" stroke="#3c2615" strokeWidth="2" />
        {/* Warm rope coil around bollard */}
        <path d="M1230 540 Q1245 548 1260 540 M1230 550 Q1245 558 1260 550" fill="none" stroke="#d9bc8c" strokeWidth="4" strokeLinecap="round" />

        {/* Warm lantern light pool cast onto planks */}
        <ellipse cx="1166" cy="612" rx="74" ry="22" fill="#ffd97d" opacity={isRecording ? 0.34 : 0.22} />
      </g>

      {/* Curved bamboo fishing rod, fishing line, and floating red-and-white bobber */}
      <g className={`scenic-fishing-tackle${isRecording ? ' is-recording' : ''}`}>
        {/* Expanding water rings around bobber */}
        <g className="scenic-bobber-ripples" transform="translate(718 564)">
          <ellipse className="scenic-bobber-ring scenic-bobber-ring--1" cx="0" cy="0" rx="22" ry="7" fill="none" stroke="#fff4d2" strokeWidth="2" opacity="0.72" />
          <ellipse className="scenic-bobber-ring scenic-bobber-ring--2" cx="0" cy="0" rx="38" ry="12" fill="none" stroke="#fff4d2" strokeWidth="1.6" opacity="0.44" />
        </g>

        {/* Fishing line dipping from rod tip to floating bobber */}
        <path
          data-scenic-part="fishing-line"
          className="scenic-fishing-line"
          d="M754 410 Q736 488 718 552"
          fill="none"
          stroke="#fff6e4"
          strokeWidth="1.7"
          strokeDasharray="none"
          opacity="0.82"
        />

        {/* Floating red-and-white bobber */}
        <g data-scenic-part="fishing-bobber" transform="translate(718 557)">
          <g className="scenic-bobber">
            <line x1="0" y1="-15" x2="0" y2="12" stroke="#f7f2e8" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M-11 0 A11 11 0 0 1 11 0 Z" fill="#df5343" stroke="#7d2b22" strokeWidth="1.8" />
            <path d="M-11 0 A11 11 0 0 0 11 0 Z" fill="#fffaf0" stroke="#7d2b22" strokeWidth="1.8" />
            <circle cx="-4" cy="-5" r="2.2" fill="#ffb8ac" opacity="0.85" />
          </g>
        </g>

        {/* Curved bamboo fishing rod held by Lumi */}
        <g data-scenic-part="fishing-rod" className="scenic-fishing-rod">
          <path
            d="M1018 532 Q902 456 754 410"
            fill="none"
            stroke="#593f1f"
            strokeWidth="8.5"
            strokeLinecap="round"
          />
          <path
            d="M1018 532 Q902 456 754 410"
            fill="none"
            stroke={`url(#${prefix}-bamboo)`}
            strokeWidth="5.4"
            strokeLinecap="round"
          />
          {/* Bamboo joint nodes */}
          <g stroke="#593f1f" strokeWidth="2.2" strokeLinecap="round">
            <line x1="970" y1="500" x2="975" y2="493" />
            <line x1="912" y1="468" x2="917" y2="461" />
            <line x1="846" y1="439" x2="850" y2="432" />
            <line x1="792" y1="421" x2="795" y2="415" />
          </g>
        </g>
      </g>

      {/* Lumi sitting happily on the wooden plank pier beside you */}
      <g
        data-scenic-part="lumi"
        data-lumi-mode={isRecording ? 'recording' : 'idle'}
        className={`scenic-lumi scenic-lumi--fishing ${isRecording ? 'is-recording' : 'is-idle'}`}
        transform="translate(1058 538)"
      >
        {isRecording ? <LumiListeningWaves /> : <LumiIdleSparkles />}
        <g className="scenic-lumi-rig">
          {/* Soft seat shadow on planks */}
          <ellipse cx="0" cy="56" rx="50" ry="11" fill="#4f331c" opacity="0.34" />

          {/* Dangling little mochi feet over the pier edge */}
          <g className="scenic-lumi-feet">
            <g className="scenic-lumi-foot scenic-lumi-foot--left">
              <ellipse cx="-24" cy="54" rx="13" ry="10" transform="rotate(-18 -24 54)" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" />
            </g>
            <g className="scenic-lumi-foot scenic-lumi-foot--right">
              <ellipse cx="14" cy="56" rx="13" ry="10" transform="rotate(14 14 56)" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" />
            </g>
          </g>

          {/* Chubby cream-mochi body */}
          <path
            d="M-36 -10 C-39 -34 -24 -46 0 -46 C24 -46 39 -34 36 -10 C47 6 50 30 42 46 C34 58 17 61 0 61 C-17 61 -34 58 -42 46 C-50 30 -47 6 -36 -10 Z"
            fill={`url(#${prefix}-mochi)`}
            stroke="#765c47"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M-34 36 C-24 52 24 52 34 36" fill="none" stroke="#e2ceb0" strokeWidth="4.5" strokeLinecap="round" opacity="0.45" />

          {/* Face: blinking idle vs attentive listening */}
          <LumiFace prefix={prefix} isRecording={isRecording} offsetX={-2} />

          {/* Cozy paws cradling the bamboo rod handle */}
          <path
            d="M-38 14 C-48 16 -52 6 -42 -2 C-34 -8 -24 -2 -26 8"
            fill={`url(#${prefix}-mochi)`}
            stroke="#765c47"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M-14 22 C-24 22 -34 14 -36 4 C-38 -4 -26 -8 -18 0"
            fill={`url(#${prefix}-mochi)`}
            stroke="#765c47"
            strokeWidth="2.8"
            strokeLinecap="round"
          />

          {/* Sage leaf cap */}
          <LumiLeafCap prefix={prefix} transform="translate(0 -32) rotate(-2)" isRecording={isRecording} />
        </g>
      </g>

      {/* Warm glowing lantern resting right on the wooden planks beside Lumi */}
      <LumiLantern prefix={prefix} x={1166} y={560} scale={0.95} isRecording={isRecording} />

      {/* Gentle golden fireflies drifting over the lake when recording */}
      <g data-scenic-part="fireflies" className={`scenic-fireflies${isRecording ? ' is-recording' : ''}`}>
        <circle className="scenic-firefly scenic-firefly--1" cx="620" cy="450" r="4" fill="#fff0a6" />
        <circle className="scenic-firefly scenic-firefly--2" cx="840" cy="410" r="3.5" fill="#ffe68a" />
        <circle className="scenic-firefly scenic-firefly--3" cx="1120" cy="442" r="4.5" fill="#fff3b5" />
        <circle className="scenic-firefly scenic-firefly--4" cx="1276" cy="472" r="3.2" fill="#ffe68a" />
        <circle className="scenic-firefly scenic-firefly--5" cx="390" cy="480" r="3.6" fill="#fff0a6" />
        <circle className="scenic-firefly scenic-firefly--6" cx="962" cy="396" r="3.2" fill="#fff4bd" />
      </g>
    </>
  );
}

function RainyForestScene({ isRecording }) {
  const prefix = 'scenic-rainy';

  return (
    <>
      <defs>
        <SharedLumiDefs prefix={prefix} />
        <linearGradient id={`${prefix}-sky`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#26403d" />
          <stop offset="48%" stopColor="#436760" />
          <stop offset="100%" stopColor="#83a399" />
        </linearGradient>
        <linearGradient id={`${prefix}-mist`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#d9ece5" stopOpacity="0" />
          <stop offset="50%" stopColor="#d9ece5" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#d9ece5" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${prefix}-water`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#4a6d68" />
          <stop offset="100%" stopColor="#203836" />
        </linearGradient>
        <linearGradient id={`${prefix}-porch-wood`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#77553b" />
          <stop offset="100%" stopColor="#493121" />
        </linearGradient>
        <linearGradient id={`${prefix}-leaf-umbrella`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7bb183" />
          <stop offset="55%" stopColor="#4d855c" />
          <stop offset="100%" stopColor="#2f5c3e" />
        </linearGradient>
      </defs>

      {/* Misty emerald forest backdrop */}
      <rect width="1600" height="520" fill={`url(#${prefix}-sky)`} />

      {/* Distant misty cedar ridges */}
      <path d="M0 450 Q240 310 520 390 Q860 470 1180 340 Q1410 265 1600 355 L1600 540 L0 540 Z" fill="#32544b" opacity="0.82" />

      {/* Swaying cedar trees */}
      <g data-scenic-part="cedar-forest" className="scenic-foliage-sway scenic-foliage-sway--left">
        <polygon points="150,145 78,430 222,430" fill="#23423a" />
        <polygon points="290,190 226,450 354,450" fill="#2b4e44" />
        <polygon points="445,230 388,465 502,465" fill="#2f564b" />
      </g>
      <g className="scenic-foliage-sway scenic-foliage-sway--right">
        <polygon points="730,210 668,465 792,465" fill="#284a40" />
        <polygon points="900,170 830,460 970,460" fill="#223f37" />
        <polygon points="1090,195 1020,465 1160,465" fill="#2a4c42" />
        <polygon points="1295,145 1215,465 1375,465" fill="#1f3b33" />
        <polygon points="1485,180 1410,475 1560,475" fill="#1a322b" />
      </g>

      {/* Drifting forest mist layer */}
      <rect className="scenic-mist" x="-120" y="310" width="1840" height="175" fill={`url(#${prefix}-mist)`} />

      {/* Rain-dappled forest pond / wet clearing */}
      <rect y="460" width="1600" height="440" fill={`url(#${prefix}-water)`} />

      {/* Rippling rain puddles */}
      <g data-scenic-part="puddle-ripples" fill="none" stroke="#c8e3dc" strokeWidth="1.8" opacity="0.52">
        <ellipse className="scenic-puddle-ripple scenic-puddle-ripple--1" cx="320" cy="575" rx="34" ry="10" />
        <ellipse className="scenic-puddle-ripple scenic-puddle-ripple--2" cx="560" cy="632" rx="44" ry="13" />
        <ellipse className="scenic-puddle-ripple scenic-puddle-ripple--3" cx="765" cy="542" rx="28" ry="8" />
        <ellipse className="scenic-puddle-ripple scenic-puddle-ripple--1" cx="190" cy="656" rx="38" ry="11" />
        <ellipse className="scenic-puddle-ripple scenic-puddle-ripple--2" cx="690" cy="672" rx="32" ry="9" />
      </g>

      {/* Diagonal rain streaks behind porch */}
      <g data-scenic-part="rain-streaks" className="scenic-rain" stroke="#d9eee8" strokeLinecap="round">
        <g className="scenic-rain-layer scenic-rain-layer--back" strokeWidth="1.5" opacity="0.34">
          <line x1="140" y1="60" x2="108" y2="170" />
          <line x1="290" y1="140" x2="258" y2="250" />
          <line x1="430" y1="40" x2="398" y2="150" />
          <line x1="590" y1="190" x2="558" y2="300" />
          <line x1="740" y1="90" x2="708" y2="200" />
          <line x1="890" y1="150" x2="858" y2="260" />
          <line x1="1060" y1="60" x2="1028" y2="170" />
          <line x1="210" y1="320" x2="178" y2="430" />
          <line x1="490" y1="350" x2="458" y2="460" />
          <line x1="790" y1="310" x2="758" y2="420" />
        </g>
        <g className="scenic-rain-layer scenic-rain-layer--front" strokeWidth="2.1" opacity="0.52">
          <line x1="88" y1="210" x2="52" y2="335" />
          <line x1="355" y1="240" x2="319" y2="365" />
          <line x1="635" y1="130" x2="599" y2="255" />
          <line x1="820" y1="265" x2="784" y2="390" />
          <line x1="510" y1="460" x2="474" y2="585" />
          <line x1="260" y1="485" x2="224" y2="610" />
          <line x1="720" y1="440" x2="684" y2="565" />
        </g>
      </g>

      {/* Sheltered wooden porch roof, beams, railing & deck */}
      <g data-scenic-part="wooden-porch">
        {/* Porch roof overhang across top-right */}
        <polygon points="840,0 1600,0 1600,192 920,136" fill="#3a2619" stroke="#26180f" strokeWidth="3" />
        <line x1="920" y1="136" x2="1600" y2="192" stroke="#6c4b32" strokeWidth="6" />
        {/* Porch support post */}
        <rect x="954" y="136" width="32" height="528" fill="#523723" stroke="#2c1c11" strokeWidth="2.6" />
        <rect x="1488" y="182" width="36" height="540" fill="#462e1d" stroke="#2c1c11" strokeWidth="2.6" />

        {/* Porch railing */}
        <rect x="964" y="544" width="548" height="18" rx="4" fill="#6b4930" stroke="#301f13" strokeWidth="2.2" />
        <g fill="#5b3d27" stroke="#301f13" strokeWidth="1.8">
          <rect x="1028" y="562" width="14" height="84" />
          <rect x="1114" y="562" width="14" height="84" />
          <rect x="1200" y="562" width="14" height="84" />
          <rect x="1286" y="562" width="14" height="84" />
          <rect x="1372" y="562" width="14" height="84" />
          <rect x="1448" y="562" width="14" height="84" />
        </g>

        {/* Porch floor planks */}
        <polygon points="886,628 1600,628 1600,900 796,900" fill={`url(#${prefix}-porch-wood)`} stroke="#2b1b11" strokeWidth="2.6" />
        <g stroke="#2f1e13" strokeWidth="2" opacity="0.55">
          <line x1="870" y1="670" x2="1600" y2="670" />
          <line x1="850" y1="718" x2="1600" y2="718" />
          <line x1="826" y1="772" x2="1600" y2="772" />
        </g>
        {/* Warm hanging lantern reflection on porch floor */}
        <ellipse cx="1142" cy="644" rx="115" ry="28" fill="#ffcf75" opacity={isRecording ? 0.28 : 0.18} />
      </g>

      {/* Hanging warm porch lantern swaying gently from the eaves */}
      <g className="scenic-hanging-lantern" style={{ transformOrigin: '1054px 146px' }}>
        <line x1="1054" y1="146" x2="1054" y2="232" stroke="#3d291a" strokeWidth="3.2" />
        <LumiLantern prefix={prefix} x={1054} y={244} scale={0.9} isRecording={isRecording} partName="porch-lantern" />
      </g>

      {/* Lumi seated on porch under a giant green leaf umbrella with steaming tea */}
      <g
        data-scenic-part="lumi"
        data-lumi-mode={isRecording ? 'recording' : 'idle'}
        className={`scenic-lumi scenic-lumi--rainy ${isRecording ? 'is-recording' : 'is-idle'}`}
        transform="translate(1208 574)"
      >
        {isRecording ? <LumiListeningWaves /> : <LumiIdleSparkles />}
        <g className="scenic-lumi-rig">
          <ellipse cx="0" cy="60" rx="54" ry="12" fill="#2a1a10" opacity="0.38" />

          {/* Giant green leaf umbrella held overhead */}
          <g data-scenic-part="leaf-umbrella" className="scenic-leaf-umbrella">
            <path d="M36 22 Q54 -36 32 -118" fill="none" stroke="#476e4e" strokeWidth="6" strokeLinecap="round" />
            <path
              d="M-92 -82 C-74 -144 4 -168 78 -134 C112 -118 122 -86 108 -72 C74 -84 36 -86 0 -80 C-36 -74 -66 -66 -92 -82 Z"
              fill={`url(#${prefix}-leaf-umbrella)`}
              stroke="#2a4e36"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <path
              d="M28 -144 Q16 -112 8 -82 M28 -144 Q-16 -120 -52 -82 M28 -144 Q64 -116 86 -78"
              fill="none"
              stroke="#98c99f"
              strokeWidth="2"
              opacity="0.55"
              strokeLinecap="round"
            />
          </g>

          {/* Cozy seated mochi body */}
          <ellipse cx="-24" cy="52" rx="14" ry="10" transform="rotate(-14 -24 52)" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" />
          <ellipse cx="24" cy="52" rx="14" ry="10" transform="rotate(14 24 52)" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" />
          <path
            d="M-38 -12 C-41 -36 -25 -48 0 -48 C25 -48 41 -36 38 -12 C49 5 52 30 43 47 C35 60 18 63 0 63 C-18 63 -35 60 -43 47 C-52 30 -49 5 -38 -12 Z"
            fill={`url(#${prefix}-mochi)`}
            stroke="#765c47"
            strokeWidth="3"
          />

          {/* Face: cozy tea blink in idle vs attentive listening while recording */}
          <LumiFace prefix={prefix} isRecording={isRecording} />

          {/* Steaming cup of warm tea */}
          <g data-scenic-part="tea-cup" transform="translate(0 28)">
            <g className="scenic-tea-cup-motion">
              <path className="scenic-steam scenic-steam--1" d="M-6 -10 Q-12 -20 -5 -30" fill="none" stroke="#f7f1e3" strokeWidth="2.3" strokeLinecap="round" opacity="0.72" />
              <path className="scenic-steam scenic-steam--2" d="M6 -12 Q12 -22 5 -32" fill="none" stroke="#f7f1e3" strokeWidth="2.3" strokeLinecap="round" opacity="0.65" />
              <path d="M16 4 C24 4 24 16 15 16" fill="none" stroke="#537461" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M-16 0 L16 0 L13 20 C12 24 6 27 0 27 C-6 27 -12 24 -13 20 Z" fill="#7ba388" stroke="#42614d" strokeWidth="2.4" strokeLinejoin="round" />
              <ellipse cx="0" cy="0" rx="16" ry="4" fill="#d9a86c" stroke="#42614d" strokeWidth="2" />
            </g>
          </g>

          {/* Paws warming around the mug */}
          <path d="M-32 24 C-24 34 -16 38 -10 34 C-7 31 -12 24 -20 20" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M32 24 C24 34 16 38 10 34 C7 31 12 24 20 20" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.6" strokeLinecap="round" />

          <LumiLeafCap prefix={prefix} transform="translate(0 -34) rotate(-1)" isRecording={isRecording} />
        </g>
      </g>

      {/* Soft fireflies peeking under the porch eaves while recording */}
      <g data-scenic-part="fireflies" className={`scenic-fireflies${isRecording ? ' is-recording' : ''}`}>
        <circle className="scenic-firefly scenic-firefly--1" cx="1010" cy="430" r="3.6" fill="#fff0a6" />
        <circle className="scenic-firefly scenic-firefly--2" cx="1140" cy="390" r="3.2" fill="#ffe585" />
        <circle className="scenic-firefly scenic-firefly--3" cx="1330" cy="445" r="3.8" fill="#fff3b5" />
      </g>
    </>
  );
}

function CampfireScene({ isRecording }) {
  const prefix = 'scenic-campfire';

  return (
    <>
      <defs>
        <SharedLumiDefs prefix={prefix} />
        <linearGradient id={`${prefix}-sky`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#0d1729" />
          <stop offset="52%" stopColor="#192b47" />
          <stop offset="100%" stopColor="#2e415e" />
        </linearGradient>
        <radialGradient id={`${prefix}-moon-halo`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff7d6" stopOpacity="0.46" />
          <stop offset="100%" stopColor="#fff7d6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${prefix}-fire-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffb84d" stopOpacity="0.65" />
          <stop offset="46%" stopColor="#e86f24" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#e86f24" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${prefix}-meadow`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1a2f32" />
          <stop offset="100%" stopColor="#0e1b1f" />
        </linearGradient>
      </defs>

      {/* Deep starry twilight sky */}
      <rect width="1600" height="520" fill={`url(#${prefix}-sky)`} />

      {/* Crescent moon */}
      <g data-scenic-part="crescent-moon" transform="translate(300 172)">
        <circle cx="0" cy="0" r="96" fill={`url(#${prefix}-moon-halo)`} />
        <path
          d="M14 -38 A40 40 0 1 0 14 38 A31 31 0 1 1 14 -38 Z"
          fill="#fff5cf"
        />
      </g>

      {/* Twinkling stars */}
      <g data-scenic-part="stars" fill="#fff7da">
        <circle className="scenic-star scenic-star--1" cx="130" cy="110" r="2.2" />
        <circle className="scenic-star scenic-star--2" cx="465" cy="96" r="2.6" />
        <circle className="scenic-star scenic-star--3" cx="615" cy="175" r="2" />
        <circle className="scenic-star scenic-star--1" cx="760" cy="84" r="3" />
        <circle className="scenic-star scenic-star--2" cx="920" cy="148" r="2.2" />
        <circle className="scenic-star scenic-star--3" cx="1090" cy="94" r="2.8" />
        <circle className="scenic-star scenic-star--1" cx="1265" cy="162" r="2.1" />
        <circle className="scenic-star scenic-star--2" cx="1430" cy="112" r="2.6" />
        <circle className="scenic-star scenic-star--3" cx="540" cy="252" r="1.8" />
        <circle className="scenic-star scenic-star--1" cx="842" cy="242" r="2" />
        <circle className="scenic-star scenic-star--2" cx="1185" cy="235" r="1.9" />
        <circle className="scenic-star scenic-star--3" cx="1510" cy="222" r="2.2" />
        {/* 4-point star sparkles */}
        <path className="scenic-star scenic-star--2" d="M685 112 Q685 122 695 122 Q685 122 685 132 Q685 122 675 122 Q685 122 685 112 Z" />
        <path className="scenic-star scenic-star--1" d="M1345 104 Q1345 112 1353 112 Q1345 112 1345 120 Q1345 112 1337 112 Q1345 112 1345 104 Z" />
      </g>

      {/* Silhouetted pine forest horizon */}
      <g fill="#12212c">
        <path d="M0 475 Q320 418 760 452 Q1190 486 1600 422 L1600 540 L0 540 Z" />
        <polygon points="88,288 30,478 146,478" />
        <polygon points="184,328 134,478 234,478" />
        <polygon points="315,346 270,478 360,478" />
        <polygon points="1245,326 1192,478 1298,478" />
        <polygon points="1368,284 1306,478 1430,478" />
        <polygon points="1498,256 1428,478 1568,478" />
      </g>

      {/* Rolling starry meadow */}
      <path d="M0 470 Q420 434 860 474 Q1240 508 1600 454 L1600 900 L0 900 Z" fill={`url(#${prefix}-meadow)`} />

      {/* Warm radial campfire light pool on meadow */}
      <ellipse
        className="scenic-campfire-glow"
        cx="935"
        cy="606"
        rx={isRecording ? 320 : 270}
        ry={isRecording ? 115 : 95}
        fill={`url(#${prefix}-fire-glow)`}
      />

      {/* Glowing crackling campfire */}
      <g data-scenic-part="campfire" className={`scenic-campfire${isRecording ? ' is-recording' : ''}`} transform="translate(935 586)">
        {/* Stone ring */}
        <g fill="#455059" stroke="#232b31" strokeWidth="2.2">
          <ellipse cx="-60" cy="24" rx="18" ry="11" />
          <ellipse cx="-32" cy="34" rx="20" ry="12" />
          <ellipse cx="4" cy="36" rx="22" ry="12" />
          <ellipse cx="40" cy="32" rx="19" ry="11" />
          <ellipse cx="64" cy="20" rx="16" ry="10" />
        </g>

        {/* Crossed firewood logs */}
        <rect x="-56" y="4" width="112" height="17" rx="8" transform="rotate(14 0 12)" fill="#5c3a21" stroke="#311d10" strokeWidth="2.4" />
        <rect x="-56" y="4" width="112" height="17" rx="8" transform="rotate(-16 0 12)" fill="#6e4628" stroke="#311d10" strokeWidth="2.4" />

        {/* Multi-layered flickering flames */}
        <g className="scenic-flame-flicker">
          <path
            d="M0 -84 C26 -52 46 -22 36 10 C28 24 -28 24 -36 10 C-46 -22 -26 -52 0 -84 Z"
            fill="#ef6c22"
          />
          <path
            d="M-6 -64 C16 -38 28 -14 20 10 C12 20 -18 20 -24 8 C-30 -16 -18 -40 -6 -64 Z"
            fill="#ffae34"
          />
          <path
            d="M2 -38 C14 -20 16 -2 8 12 C2 18 -10 18 -12 8 C-14 -4 -8 -22 2 -38 Z"
            fill="#fff3b5"
          />
        </g>

        {/* Rising glowing embers */}
        <g data-scenic-part="embers" className="scenic-embers">
          <circle className="scenic-ember scenic-ember--1" cx="-16" cy="-76" r="3.4" fill="#ffd166" />
          <circle className="scenic-ember scenic-ember--2" cx="18" cy="-94" r="2.8" fill="#ff9f38" />
          <circle className="scenic-ember scenic-ember--3" cx="4" cy="-118" r="2.5" fill="#ffe699" />
          <circle className="scenic-ember scenic-ember--4" cx="-28" cy="-102" r="2.4" fill="#ff8f2b" />
          <circle className="scenic-ember scenic-ember--5" cx="30" cy="-74" r="3" fill="#ffd97d" />
        </g>
      </g>

      {/* Mossy wooden log beside the campfire */}
      <g data-scenic-part="mossy-log" transform="translate(1152 586)">
        <ellipse cx="0" cy="48" rx="110" ry="18" fill="#091215" opacity="0.52" />
        <rect x="-104" y="8" width="204" height="44" rx="22" fill="#593c28" stroke="#2d1d12" strokeWidth="2.8" />
        <ellipse cx="-92" cy="30" rx="14" ry="21" fill="#825b3e" stroke="#2d1d12" strokeWidth="2.4" />
        <ellipse cx="-92" cy="30" rx="6" ry="10" fill="none" stroke="#4f3320" strokeWidth="1.6" />
        {/* Soft forest moss patches */}
        <path d="M-58 8 Q-36 -2 -12 10 Q14 2 44 10 Q66 4 86 14 Q62 20 34 16 Q0 22 -36 16 Z" fill="#4f7c58" stroke="#315238" strokeWidth="1.8" />
      </g>

      {/* Lumi sitting on the mossy log holding its warm lantern */}
      <g
        data-scenic-part="lumi"
        data-lumi-mode={isRecording ? 'recording' : 'idle'}
        className={`scenic-lumi scenic-lumi--campfire ${isRecording ? 'is-recording' : 'is-idle'}`}
        transform="translate(1156 544)"
      >
        {isRecording ? <LumiListeningWaves /> : <LumiIdleSparkles />}
        <g className="scenic-lumi-rig">
          <ellipse cx="-20" cy="52" rx="13" ry="10" transform="rotate(-14 -20 52)" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" />
          <ellipse cx="20" cy="52" rx="13" ry="10" transform="rotate(14 20 52)" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" />

          <path
            d="M-36 -12 C-39 -36 -24 -48 0 -48 C24 -48 39 -36 36 -12 C47 5 50 30 42 47 C34 59 17 62 0 62 C-17 62 -34 59 -42 47 C-50 30 -47 5 -36 -12 Z"
            fill={`url(#${prefix}-mochi)`}
            stroke="#765c47"
            strokeWidth="3"
          />

          <LumiFace prefix={prefix} isRecording={isRecording} />

          {/* Paw holding warm lantern stick */}
          <g className="scenic-campfire-lantern-rig">
            <path d="M-38 14 C-50 18 -56 8 -46 0 C-38 -6 -28 0 -30 10" fill={`url(#${prefix}-mochi)`} stroke="#765c47" strokeWidth="2.8" strokeLinecap="round" />
            <path d="M-46 10 L-62 -24 C-64 -30 -72 -32 -80 -32" fill="none" stroke="#805a3c" strokeWidth="4.4" strokeLinecap="round" />
            <LumiLantern prefix={prefix} x={-80} y={-20} scale={0.78} isRecording={isRecording} />
          </g>

          <LumiLeafCap prefix={prefix} transform="translate(0 -34) rotate(2)" isRecording={isRecording} />
        </g>
      </g>

      {/* Subtle meadow fireflies when recording */}
      <g data-scenic-part="fireflies" className={`scenic-fireflies${isRecording ? ' is-recording' : ''}`}>
        <circle className="scenic-firefly scenic-firefly--1" cx="560" cy="520" r="3.6" fill="#fff0a6" />
        <circle className="scenic-firefly scenic-firefly--2" cx="725" cy="488" r="3.2" fill="#ffe585" />
        <circle className="scenic-firefly scenic-firefly--3" cx="1295" cy="496" r="4" fill="#fff3b5" />
        <circle className="scenic-firefly scenic-firefly--4" cx="420" cy="554" r="3" fill="#ffe68a" />
      </g>
    </>
  );
}

export function ScenicBackdrop({
  themeId = DEFAULT_SCENIC_THEME_ID,
  isRecording = false,
  reducedMotion = false,
}) {
  const theme = getScenicTheme(themeId);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mediaQuery = window.matchMedia('(max-width: 900px)');
    const syncViewport = () => setIsMobileViewport(Boolean(mediaQuery.matches));
    syncViewport();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncViewport);
      return () => mediaQuery.removeEventListener('change', syncViewport);
    }
    if (typeof mediaQuery.addListener === 'function') {
      mediaQuery.addListener(syncViewport);
      return () => mediaQuery.removeListener(syncViewport);
    }
    return undefined;
  }, []);

  const viewBox = isMobileViewport
    ? (MOBILE_VIEWBOX_BY_THEME[theme.id] || DESKTOP_VIEWBOX)
    : DESKTOP_VIEWBOX;

  const className = [
    'scenic-backdrop',
    `scenic-backdrop--${theme.id}`,
    isRecording ? 'is-recording' : '',
    reducedMotion ? 'is-reduced-motion' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <svg
      className={className}
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      data-theme={theme.id}
      data-recording={isRecording ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
    >
      <title>{theme.name}</title>
      {theme.id === 'rainy-forest' ? (
        <RainyForestScene isRecording={isRecording} />
      ) : theme.id === 'campfire' ? (
        <CampfireScene isRecording={isRecording} />
      ) : (
        <FishingScene isRecording={isRecording} />
      )}
    </svg>
  );
}

export default ScenicBackdrop;
