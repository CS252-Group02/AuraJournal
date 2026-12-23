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

// Reuse one layered silhouette at different depths. Fixed variation keeps the
// landscape still across transcript updates and during server rendering.
function LandscapeDefs({ prefix }) {
  return (
    <defs>
      <g id={`${prefix}-fir`}>
        <path d="M-2 0L0 -100 2 0Z" />
        <path d="M0 -100L-5 -85 -3 -86 -10 -74 -5 -76 -15 -63 -8 -66 -19 -52 -11 -54
          -22 -40 -13 -43 -26 -28 -19 -30 -28 -21 -16 -24 -32 -9 -22 -12 -25 -8
          -7 -12 0 -9 15 -12 30 -7 23 -15 32 -12 15 -27 26 -23 17 -34 23 -31
          12 -45 22 -41 10 -57 18 -54 7 -69 13 -66 6 -80 9 -77Z" />
        <path d="M0 -94L-7 -75 -3 -77 -13 -62 -6 -64 -17 -48 -9 -51 -21 -35 -12 -38
          -25 -22 -12 -27 -27 -12 -4 -18 0 -34Z" fill="#cadfc6" opacity=".12" />
      </g>
      <g id={`${prefix}-grass`}>
        <path d="M0 0Q-16 -34 -44 -43Q-17 -42 -7 -20Q-12 -62 -26 -71Q-7 -64 -2 -30
          Q-1 -80 14 -91Q4 -68 7 -25Q20 -57 44 -61Q16 -42 12 -14Q30 -31 50 -23
          Q25 -20 13 0Z" />
        <path d="M3 -4Q-8 -46 -16 -56M7 -7Q15 -41 30 -52" stroke="#ffeab2" strokeOpacity=".2" fill="none" />
      </g>
    </defs>
  );
}

function TreeLine({ prefix, y, height, color, count, offset = 0 }) {
  // Animate small stands rather than every distant tree. The water reflection
  // uses the same grouping and delays, mirrored around the shoreline.
  const stands = Array.from({ length: 10 }, () => []);
  for (let i = 0; i < count; i++) {
    const x = (i + .36 * Math.sin(i * 4.34)) * 1600 / (count - 1);
    const h = height * (.7 + .23 * Math.cos(i * 2.8 + offset) + .17 * Math.sin(i * .33) + .12 * Math.sin(i ** 2));
    stands[Math.floor(i * stands.length / count)].push(
      <use key={i} href={`#${prefix}-fir`} transform={`translate(${x} 0) scale(${h / 100})`} />
    );
  }
  return <g fill={color} transform={`translate(0 ${y})`}>
    {stands.map((trees, i) => (
      <g key={i} className="scenic-forest-sway" style={{ animationDelay: `-${i * .43 + offset * .33}s` }}>
        {trees}
      </g>
    ))}
  </g>;
}

function SwayingFir({ prefix, x, y, scale, fill }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`} fill={fill}>
    <use href={`#${prefix}-fir`} className="scenic-foliage-sway"
      style={{ animationDelay: `-${x / 310}s`, animationDuration: `${5.2 + scale * .46}s` }} />
  </g>;
}

function WaterSurface({ prefix, y, forest = false, sunX = 460 }) {
  return <g transform={`translate(0 ${y})`}>
    <g opacity=".19" transform="scale(1 -.52)">
      <TreeLine prefix={prefix} y={0} height={forest ? 225 : 84} color="#173a39"
        count={forest ? 28 : 86} offset={forest ? 2 : 0} />
    </g>
    <path d="M0 0H1600" stroke="#f7e4ac" opacity={forest ? .18 : .65} strokeWidth="3" />
    <g className="scenic-surface" strokeLinecap="round">
      {Array.from({ length: 128 }, (_, i) => {
        const depth = ((i * 37) % 131) / 131;
        const x = (i * 631) % 1600;
        const length = 8 + (i % 7) * (3 + 11 * depth);
        const lit = !forest && Math.abs(x - sunX) < 115 + depth * 115;
        return <path key={i} d={`M${x} ${6 + depth ** 2 * 480} q${length / 2} -2 ${length} 0`}
          stroke={lit ? '#fff3c5' : i % 3 ? '#cce3d9' : '#123e42'}
          strokeWidth={1 + depth * 2} opacity={lit ? .66 : .12 + (i % 4) * .04} />;
      })}
    </g>
  </g>;
}

function Bank({ prefix, night = false }) {
  return <g>
    <path d="M0 728Q300 894 543 846T998 865Q1340 854 1600 738V1120H0Z" fill={night ? '#0d1d25' : '#1a3836'} />
    <g className="scenic-reeds" fill={night ? '#625a43' : '#95673e'}>
      {[42, 113, 146, 520, 561, 609, 715, 1290, 1465, 1501, 1570].map((x, i) => (
        <g key={x} transform={`translate(${x} 865) rotate(${11 * Math.sin(i * 5)}) scale(${1 + .24 * Math.sin(i * 2)})`}>
          <path d="M0 0Q-10 -55 0 -138" fill="none" stroke="#415b45" strokeWidth="4" />
          <rect x="-5" y="-161" width="10" height="42" rx="5" transform="rotate(6 0 -138)" />
        </g>
      ))}
    </g>
    {[0, 1].map(row => (
      <g className="scenic-bank-grass" style={{ animationDelay: row ? "-2s" : "-.4s" }} key={row} fill={night ? ['#243f40', '#10252b'][row] : ['#406657', '#183c38'][row]}>
        {Array.from({ length: 42 }, (_, i) => {
          const x = i * 40 + row * 16 + 13 * Math.sin(i * 7.6);
          const y = 890 - 130 * ((x - 800) / 800) ** 2 + 40 * row + 12 * Math.sin(i * 8);
          const size = .84 + .48 * Math.sin(i * 3.7 + row) + .28 * Math.sin(i * .5);
          return <use key={i} href={`#${prefix}-grass`}
            transform={`translate(${x} ${y}) rotate(${22 * Math.cos(i)}) scale(${i % 2 ? -1 : 1} ${size})`} />;
        })}
      </g>
    ))}
  </g>;
}

function FishingScene({ isRecording, mobile }) {
  const prefix = 'scenic-fishing';
  const sunX = mobile ? 978 : 460;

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
        <radialGradient id={`${prefix}-sun-reflect`}>
          <stop offset="0%" stopColor="#fff3c4" stopOpacity="0.72" />
          <stop offset="52%" stopColor="#f7cf86" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#f7cf86" stopOpacity="0" />
        </radialGradient>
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
      <LandscapeDefs prefix={prefix} />
      <rect width="1600" height="440" fill={`url(#${prefix}-sky)`} />

      {/* Low golden sun & gentle sunbeams */}
      <g className="scenic-sun-group" transform={mobile ? 'translate(518 -29)' : undefined}>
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

      <g transform={mobile ? 'translate(784 284) scale(.64)' : 'translate(0 186)'}>
        <g data-scenic-part="flock" className="scenic-flock" fill="none" stroke="#624e3f" strokeWidth="3" strokeLinecap="round">
          {[[0, 36], [60, 10], [113, 29], [148, 55]].map(([x, y], i) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${1 - i * .1})`}>
              <path className="scenic-bird" style={{ animationDelay: `-${.37 * i}s` }}
                d="M-20 -10Q-9 -13 0 0Q8 -14 21 -11" />
            </g>
          ))}
        </g>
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

      <TreeLine prefix={prefix} y={435} height={84} count={86} color="#34594f" />
      <g transform="translate(642 420)">
        <rect x="-40" width="80" height="14" fill="#765139" />
        <path d="M-40 0L-16 -24H22L40 0Z" fill="#693f32" />
        <path d="M-40 0L-16 -24 5 0V14H-40Z" fill="#ac7548" />
        <path d="M-46 3L-16 -26 9 2M-16 -26H22" fill="none" stroke="#402f2b" strokeWidth="4" />
        <path d="M-24 4h12v9h-12zM15 3h13v8H15z" fill="#ffe5a0" />
      </g>
      <rect y="434" width="1600" height="680" fill={`url(#${prefix}-lake)`} />
      <WaterSurface prefix={prefix} y={434} sunX={sunX} />
      <g transform={mobile ? 'translate(960 765)' : 'translate(520 697)'}>
        <g className="scenic-shoal" data-scenic-part="shoal" fill="#103f46">
          {[[0, 0], [-58, -22], [-76, 18]].map(([x, y], i) => (
            <g key={x} transform={`translate(${x} ${y}) scale(${1 - i * .15})`}>
              <ellipse rx="21" ry="7" />
              <path className="scenic-tail" style={{ animationDelay: `-${i * .16}s` }} d="M-15 0L-34 -10Q-29 0 -34 10Z" />
            </g>
          ))}
        </g>
      </g>

      {/* Warm golden reflection column on lake */}
      <ellipse cx={sunX} cy="531" rx="180" ry="98" fill={`url(#${prefix}-sun-reflect)`} />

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
        <g className="scenic-foliage-sway scenic-willow">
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
        <SwayingFir prefix={prefix} x={1435} y={456} scale={2.1} fill="#2d5547" />
        <SwayingFir prefix={prefix} x={1540} y={462} scale={2.95} fill="#233f35" />
      </g>

      {/* Reflections of wooden pier pilings in lake */}
      <g opacity="0.34" fill="#182e33">
        <rect x="858" y="704" width="22" height="106" rx="4" />
        <rect x="1076" y="756" width="26" height="114" rx="4" />
        <rect x="1330" y="810" width="30" height="90" rx="4" />
      </g>

      <g data-scenic-part="jumping-fish" transform={mobile ? 'translate(836 536)' : 'translate(788 514)'}>
        <g className="scenic-leap">
          <path d="M-12 0 Q-27 -15 -22 0 Q-28 15 -12 0" fill="#d96632" />
          <path d="M-14 0 Q-1 -17 16 -1 Q4 12 -14 0" fill="#f5a14d" stroke="#90472f" strokeWidth="1.5" />
          <path d="M-9 1 Q1 3 14 -1 Q4 10 -9 1" fill="#fff0c1" />
          <circle cx="8" cy="-3" r="1.8" fill="#442b23" />
        </g>
        {[0, 116].map(x => (
          <g key={x} transform={`translate(${x} 0)`} style={{ '--impact': x ? '1s' : '0s' }}>
            <ellipse className="scenic-impact" rx="40" ry="8" fill="none" stroke="#fff9d4" strokeWidth="2" />
            <path className="scenic-spray" d="M-14 -2l-6 -5M-5 -6l-2 -8M9 -5l4 -8M18 -2l5 -3"
              stroke="#fff9d4" strokeWidth="3" strokeLinecap="round" />
          </g>
        ))}
      </g>
      <g data-scenic-part="dragonfly" transform="translate(940 363)">
        <g className="scenic-hover">
          <path className="scenic-wings" d="M0 0Q-30 -19 -28 -6L0 0Q-28 20 -28 7ZM0 0Q9 -22 12 -9L0 0Q14 20 13 8Z"
            fill="#fffadc" fillOpacity=".85" stroke="#759899" />
          <path d="M-21 0H4" stroke="#245d5c" strokeWidth="4" strokeLinecap="round" />
          <circle cx="4" r="3.8" fill="#3c9893" />
        </g>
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

      <g transform={mobile ? 'translate(1237 649) scale(.75)' : 'translate(1310 666)'}>
        <ellipse rx="76" ry="13" cx="24" fill="#3c241d" opacity=".46" />
        <path d="M-38 -69L-29 -6Q0 6 29 -6L38 -69Z" fill="#547477" stroke="#293f42" strokeWidth="3" />
        <path d="M-31 -63L-24 -9L-14 -6L-18 -60" fill="#e3d5ac" opacity=".52" />
        <ellipse cy="-69" rx="38" ry="11" fill="#2b424a" stroke="#e3cfac" strokeWidth="4" />
        <path d="M-37 -54C-44 -124 44 -124 37 -54" fill="none" stroke="#46372b" strokeWidth="4" />
        <path d="M-11 -95H11" stroke="#b4733f" strokeWidth="8" strokeLinecap="round" />
      </g>
      <Bank prefix={prefix} />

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

function RainyForestScene({ isRecording, mobile }) {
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
      <LandscapeDefs prefix={prefix} />
      <rect width="1600" height="520" fill={`url(#${prefix}-sky)`} />

      {/* Distant misty cedar ridges */}
      <path d="M0 450 Q240 310 520 390 Q860 470 1180 340 Q1410 265 1600 355 L1600 540 L0 540 Z" fill="#32544b" opacity="0.82" />

      <TreeLine prefix={prefix} y={426} height={210} color="#40645d" count={35} />
      <TreeLine prefix={prefix} y={462} height={225} color="#31564c" count={28} offset={2} />
      <g data-scenic-part="cedar-forest">
        <SwayingFir prefix={prefix} x={61} y={479} scale={4.3} fill="#17352f" />
        <SwayingFir prefix={prefix} x={204} y={480} scale={3.2} fill="#234339" />
        <SwayingFir prefix={prefix} x={420} y={478} scale={2.5} fill="#294f44" />
        {[735, 878, 1120, 1320, 1510].map((x, i) =>
          <SwayingFir key={x} prefix={prefix} x={x} y={477} scale={[2.5, 3.2, 2, 3, 3.5][i]}
            fill={i % 2 ? '#193831' : '#24493e'} />)}
      </g>

      {/* Drifting forest mist layer */}
      <g className="scenic-mist" fill={`url(#${prefix}-mist)`}>
        <path d="M-120 339Q210 240 530 332T1080 338T1720 315V484H-120Z" />
        <ellipse cx="710" cy="400" rx="372" ry="46" opacity=".5" />
      </g>

      {/* Rain-dappled forest pond / wet clearing */}
      <rect y="460" width="1600" height="650" fill={`url(#${prefix}-water)`} />
      <WaterSurface prefix={prefix} y={460} forest />
      <Bank prefix={prefix} />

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
        {['back', 'front'].map((layer, i) => (
          <path key={layer} className={`scenic-rain-layer scenic-rain-layer--${layer}`}
            strokeWidth={i ? 1.7 : 1.1} d={Array.from({ length: i ? 60 : 108 }, (_, n) => {
              const x = (n * 563 + 93 * i) % 1650;
              const y = (n * 173 + n ** 2 * 7 + 120 * i) % (x > 975 ? 386 : 620);
              const length = (i ? 28 : 13) + (n % 7) * 2;
              return `M${x} ${y}l${-length * .28} ${length}`;
            }).join(' ')} />
        ))}
      </g>

      <g data-scenic-part="windblown-leaves">
        {[390, 705, 1120, 1320].map((x, i) => (
          <g key={x} transform={`translate(${x} 110)`}>
            <g className="scenic-falling-leaf" style={{ animationDelay: `-${i * 3.7}s` }}>
              <path d="M-15 4Q-8 -12 14 -4Q6 11 -15 4" fill={i % 2 ? '#dba95f' : '#b9cd77'} />
              <path d="M-18 6Q-7 0 8 -2" fill="none" stroke="#596735" strokeWidth="1.5" />
            </g>
          </g>
        ))}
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
        <polygon points="886,628 1600,628 1600,1110 727,1110" fill={`url(#${prefix}-porch-wood)`} stroke="#2b1b11" strokeWidth="2.6" />
        {[632, 670, 718, 772, 838, 916, 1006].map((y, i) => {
          const x = 888 - (y - 628) * .33;
          const seam = 1040 + (i * 163) % 460;
          return <g key={y} transform={`translate(0 ${y})`}>
            <path d={`M${x} 0H1600M${seam} 0l-6 ${36 + i * 9}`} stroke="#352012" strokeWidth="3" />
            <path d={`M${x} 3H1600M${x + 20} 18q90 -5 222 1t165 -2M1340 27q100 -8 240 -4`}
              fill="none" stroke="#ffcb89" strokeWidth="2" opacity=".19" />
            <circle cx={x + 14} cy="9" r="2.5" fill="#382314" />
          </g>;
        })}
        <path d="M970 628L921 901H967L1005 628M1478 628L1515 901H1560L1518 628" fill="#26180f" opacity=".29" />
        {/* Warm hanging lantern reflection on porch floor */}
        <radialGradient id={`${prefix}-lamplight`}>
          <stop stopColor="#ffc669" stopOpacity={isRecording ? .58 : .42} />
          <stop offset="1" stopColor="#f69c41" stopOpacity="0" />
        </radialGradient>
        <ellipse className="scenic-lantern-reflection" cx="1080" cy="660" rx="212" ry="94" fill={`url(#${prefix}-lamplight)`} />
        <path d="M988 644h137M1020 651h63M1006 681h98M1038 689h114M1000 738h70" stroke="#ffe0a4" opacity=".35" strokeWidth="3" />
        <g data-scenic-part="tea-tray" transform="translate(1128 738)">
          <ellipse cx="22" cy="6" rx="119" ry="25" fill="#27160f" opacity=".43" />
          <ellipse rx="98" ry="23" fill="#693b25" stroke="#402317" strokeWidth="3" />
          <ellipse cy="-6" rx="98" ry="21" fill="#aa6640" stroke="#d39a65" strokeWidth="3" />
          <ellipse cy="-6" rx="87" ry="16" fill="#754128" />
          <g transform="translate(-27 -12)" stroke="#2a3830" strokeWidth="3">
            <path d="M-25 -37C-70 -51 -66 -2 -29 -11" fill="none" strokeWidth="9" />
            <path d="M27 -29Q42 -29 49 -47L61 -46Q46 -10 24 -9" fill="#689381" />
            <path d="M-22 -45Q-53 -11 -23 0Q0 7 23 0Q53 -11 22 -45Z" fill="#689381" />
            <path d="M6 -42Q32 -4 -9 2Q52 7 22 -42" fill="#3a5d52" stroke="none" />
            <path d="M-26 -43Q0 -63 26 -43Q0 -36 -26 -43Z" fill="#abb998" />
            <circle cy="-55" r="5" fill="#e2b577" />
            <path d="M-19 -34Q-27 -27 -26 -19" fill="none" stroke="#ffe6a7" strokeLinecap="round" />
          </g>
          <ellipse cx="50" cy="-6" rx="27" ry="8" fill="#e7ceb1" />
          <path d="M33 -31H67L62 -8Q50 -2 38 -8Z" fill="#bdcbb0" stroke="#354936" strokeWidth="2" />
          <ellipse cx="50" cy="-31" rx="17" ry="5" fill="#934e24" stroke="#fff2cc" strokeWidth="3" />
          <g transform="translate(50 -36)" stroke="#fff7db" strokeWidth="3" strokeLinecap="round" fill="none">
            <path className="scenic-tea-vapor" d="M-6 0C-20 -14 8 -24 -6 -41" />
            <path className="scenic-tea-vapor" style={{ animationDelay: '-1.8s' }} d="M6 0C24 -20 -6 -26 12 -46" />
          </g>
        </g>
        <g transform={mobile ? 'translate(1350 698) scale(.85)' : 'translate(1394 682)'}>
          <ellipse cx="23" rx="84" ry="14" fill="#261d1b" opacity=".52" />
          <path d="M-43 -62L-31 -4Q0 5 31 -4L43 -62Z" fill="#ae6244" stroke="#472b1f" strokeWidth="3" />
          <path d="M4 -59L0 0L31 -4L43 -61" fill="#713d31" />
          <rect x="-48" y="-70" width="96" height="17" rx="4" fill="#cf8254" stroke="#542e23" strokeWidth="3" />
          {[-68,-42,-18,12,35,66].map((angle, i) =>
            <g key={angle} transform={`translate(0 -70) rotate(${angle}) scale(1 ${i % 2 ? 1 : .78})`}>
              <g className="scenic-porch-leaf" style={{ animationDelay: `-${i * .47}s` }}>
                <path d="M0 0Q-5 -48 19 -100Q-30 -89 0 0" fill={i < 3 ? '#96b466' : '#537a48'} />
                <path d="M0 0Q-6 -70 19 -100Q42 -62 0 0" fill={i < 3 ? '#597d4c' : '#32583e'} />
              </g>
            </g>)}
        </g>
      </g>

      <g data-scenic-part="roof-drips" fill="#e2fbff" style={{ '--drop-distance': mobile ? '356px' : '398px' }}>
        {(mobile ? [1350, 1366] : [924, 940]).map((x, i) => (
          <g key={x} transform={`translate(${x} ${mobile ? 172 : 140})`} style={{ '--drip-delay': i ? '-1.8s' : '0s' }}>
            <path className="scenic-roof-drop" d="M0 0Q-9 16 0 16Q9 16 0 0" />
            <g transform="translate(0 414)" visibility={mobile ? 'hidden' : 'visible'}>
              <ellipse className="scenic-drip-ring" rx="32" ry="7" fill="none" stroke="#d5f4ef" strokeWidth="2" />
            </g>
          </g>
        ))}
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

function CampfireScene({ isRecording, mobile }) {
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
      <LandscapeDefs prefix={prefix} />
      <rect width="1600" height="520" fill={`url(#${prefix}-sky)`} />
      <g fill="#f9f0dd">
        {Array.from({ length: 124 }, (_, i) => (
          <circle key={i} cx={(i * 617) % 1600} cy={30 + (i * i * 37) % 358}
            r={.7 + i % 5 * .25} opacity={.32 + i % 4 * .16} />
        ))}
      </g>

      {/* Crescent moon */}
      <g data-scenic-part="crescent-moon" transform={mobile ? 'translate(952 299) scale(.65)' : 'translate(300 172)'}>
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

      <g data-scenic-part="shooting-stars">
        {(mobile ? [[1160, 332], [1060, 295]] : [[1160, 214], [680, 110]]).map(([x, y], i) => (
          <g key={x} transform={`translate(${x} ${y}) rotate(-25)`}>
            <g className="scenic-meteor" style={{ animationDelay: i ? '-6s' : '-13s' }}>
              <path d="M0 -2L155 0L0 2Z" fill="#fff6ce" opacity=".65" />
              <circle r="9" fill="#ffe6a8" opacity=".18" />
              <circle r="3" fill="#fffbea" />
            </g>
          </g>
        ))}
      </g>

      {/* Silhouetted pine forest horizon */}
      <path fill="#344e69" d="M0 310L154 269 289 366 499 218 596 303 627 291 794 381 977 322 1020 336 1239 232 1470 380 1600 299V510H0Z" />
      <path fill="#7892a5" opacity=".64" d="M375 305L499 218 596 303 512 251 537 290 487 246 471 278 465 262ZM1155 272L1239 232 1331 291 1245 254 1251 268 1228 250 1212 268 1211 257Z" />
      <path fill="#233b51" d="M0 360L272 310 433 389 686 295 816 382 926 360 986 391 1180 338 1334 376 1600 296V525H0Z" />
      <TreeLine prefix={prefix} y={472} height={135} count={61} color="#192f42" />
      <g fill="#12212c">
        <path d="M0 475 Q320 418 760 452 Q1190 486 1600 422 L1600 540 L0 540 Z" />
        <TreeLine prefix={prefix} y={479} height={104} count={43} color="#12212c" offset={3} />
        {[78, 180, 326, 1250, 1370, 1520].map((x, i) => (
          <SwayingFir key={x} prefix={prefix} x={x} y={480} scale={[3.4, 2.2, 1.4, 1.5, 2.5, 3.45][i]} />
        ))}
      </g>

      {/* Rolling starry meadow */}
      <path d="M0 470 Q420 434 860 474 Q1240 508 1600 454 L1600 1120 L0 1120 Z" fill={`url(#${prefix}-meadow)`} />
      <g data-scenic-part="tent" transform={mobile ? 'translate(1220 472) scale(.59)' : 'translate(620 471)'}>
        <ellipse cy="85" rx="185" ry="32" fill="#091c24" />
        <path d="M-144 80L-34 -62 65 -48 151 71 18 92Z" fill="#965538" stroke="#261d21" strokeWidth="4" />
        <path d="M-144 80L-34 -62 18 92Z" fill="#55363a" />
        <path d="M-109 83L-35 -39 -8 89Z" fill="#ffc76e" />
        <path d="M-34 -62L-8 89 18 92ZM-144 80L-34 -62 -109 83Z" fill="#c8814d" />
        <path d="M-34 -62L65 -48 151 71M-34 -62L18 92 151 71M9 -56L72 83" fill="none" stroke="#edab5d" strokeWidth="3" />
        <path d="M-34 -62L-184 93M65 -48L184 84" fill="none" stroke="#b0a095" strokeWidth="1.8" />
        <ellipse className="scenic-tent-light" cx="-55" cy="53" rx="134" ry="120" fill={`url(#${prefix}-fire-glow)`} />
      </g>
      <ellipse cx="968" cy="615" rx="365" ry="128" fill={`url(#${prefix}-fire-glow)`} opacity=".28" />
      <g fill="#405c4e">
        {Array.from({ length: 65 }, (_, i) => {
          const x = (i * 283) % 1600;
          const y = 578 + (i * 137) % 280;
          return <use key={i} href={`#${prefix}-grass`} opacity={.38 + .1 * (i % 4)}
            transform={`translate(${x} ${y}) scale(${(y - 450) / 600})`} />;
        })}
      </g>
      <Bank prefix={prefix} night />

      {/* Warm radial campfire light pool on meadow */}
      <ellipse
        className="scenic-campfire-glow"
        cx="935"
        cy="606"
        rx={isRecording ? 320 : 270}
        ry={isRecording ? 115 : 95}
        fill={`url(#${prefix}-fire-glow)`}
      />

      <g data-scenic-part="woodsmoke" transform="translate(935 510)" fill="none" stroke="#d8cddd" strokeLinecap="round">
        {[0, 1, 2].map(i => (
          <path key={i} className="scenic-smoke" style={{ animationDelay: `-${i * 2}s` }}
            d="M0 0C-32 -26 26 -34 4 -62S-34 -94 -18 -112" strokeWidth="12" />
        ))}
      </g>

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

      <g transform="translate(1138 706) rotate(-9)">
        <ellipse cx="12" cy="13" rx="91" ry="21" fill="#08181a" opacity=".66" />
        {[[0, 0], [30, 12], [14, -17]].map(([x, y]) => (
          <g key={x} transform={`translate(${x - 53} ${y})`}>
            <rect y="-16" width="95" height="32" rx="12" fill="#4d342c" stroke="#261e1a" strokeWidth="2" />
            <path d="M5 -12H82M32 -5L60 -7" stroke="#935933" strokeWidth="3" />
            <ellipse rx="13" ry="16" fill="#be8250" stroke="#533427" strokeWidth="3" />
            <ellipse rx="7" ry="10" fill="none" stroke="#865632" strokeWidth="2" />
          </g>
        ))}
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

      <g data-scenic-part="meadow-lights" fill="#fff0a6">
        {[[425,530], [674,618], [774,386], [875,428], [1025,697], [1240,645], [1370,548], [1480,405]].map(([x,y], i) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <g className="scenic-glowbug" style={{ animationDelay: `-${i * 2.4}s`, animationDuration: `${7 + i % 4}s` }}>
              <circle r="16" fill={`url(#${prefix}-fire-glow)`} />
              <circle r="2.7" />
            </g>
          </g>
        ))}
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
        <RainyForestScene isRecording={isRecording} mobile={isMobileViewport} />
      ) : theme.id === 'campfire' ? (
        <CampfireScene isRecording={isRecording} mobile={isMobileViewport} />
      ) : (
        <FishingScene isRecording={isRecording} mobile={isMobileViewport} />
      )}
    </svg>
  );
}

export default ScenicBackdrop;
