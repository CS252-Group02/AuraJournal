import React, { useId } from "react";

export interface SceneArtSvgProps {
  sceneType: string;
  className?: string;
}

/**
 * Crisp, archival vector artwork for all memoir chapter/arc/POI scene types.
 * Covers backend sceneType keys ("reflection", "study", "craft", "ritual", "wandering")
 * as well as pack keys ("desk", "rain", "night", "trail", "bridge", "hearth").
 * Uses React's useId() so gradient/clip IDs never collide across mounted cards & pins.
 */
export const SceneArtSvg: React.FC<SceneArtSvgProps> = ({ sceneType, className = "" }) => {
  const id = useId().replace(/:/g, "");
  const key = sceneType.toLowerCase();

  const renderScene = () => {
    switch (key) {
      case "reflection":
        return (
          <>
            <defs>
              <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1e2d4f" />
                <stop offset="65%" stopColor="#354b76" />
                <stop offset="100%" stopColor="#c78f69" />
              </linearGradient>
              <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffe7a6" stopOpacity="0.82" />
                <stop offset="100%" stopColor="#ffe7a6" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="260" height="150" fill={`url(#${id}-sky)`} />
            <circle cx="192" cy="44" r="36" fill={`url(#${id}-glow)`} />
            <path d="M188 26 A13 13 0 1 0 188 52 A10 10 0 1 1 188 26 Z" fill="#fae29c" />
            <rect y="102" width="260" height="48" fill="#d9c6aa" />
            <rect x="26" y="16" width="114" height="86" rx="4" fill="#2c4166" stroke="#7d644b" strokeWidth="5" />
            <line x1="83" y1="16" x2="83" y2="102" stroke="#7d644b" strokeWidth="3.5" />
            <line x1="26" y1="59" x2="140" y2="59" stroke="#7d644b" strokeWidth="3.5" />
            <path d="M150 116 L202 108 L244 118 L192 132 Z" fill="#fbfaf6" stroke="#6f5a46" strokeWidth="2" />
            <rect x="92" y="96" width="22" height="24" rx="4" fill="#4f7c8a" stroke="#2c4d59" strokeWidth="2" />
            <path d="M114 102 C121 102 121 114 114 114" fill="none" stroke="#2c4d59" strokeWidth="2.4" />
            <path d="M99 91 Q96 84 101 79 M107 90 Q110 83 105 78" fill="none" stroke="#f7eedc" strokeWidth="1.8" strokeLinecap="round" opacity="0.8" />
          </>
        );

      case "study":
        return (
          <>
            <defs>
              <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d9e5ec" />
                <stop offset="100%" stopColor="#b9cedb" />
              </linearGradient>
              <radialGradient id={`${id}-lamp`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffe599" stopOpacity="0.72" />
                <stop offset="100%" stopColor="#ffe599" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="260" height="150" fill={`url(#${id}-wall)`} />
            <rect y="104" width="260" height="46" fill="#c7a078" />
            <circle cx="196" cy="52" r="46" fill={`url(#${id}-lamp)`} />
            <path d="M196 104 L196 52 L176 48" fill="none" stroke="#475569" strokeWidth="4" strokeLinecap="round" />
            <path d="M158 52 L194 52 L187 34 L165 34 Z" fill="#326778" stroke="#1c2541" strokeWidth="2" />
            {/* Stacked archival volumes */}
            <rect x="28" y="88" width="66" height="16" rx="2" fill="#2b3860" stroke="#1c2541" strokeWidth="1.8" />
            <rect x="34" y="74" width="58" height="14" rx="2" fill="#8b5d44" stroke="#5a3927" strokeWidth="1.8" />
            <rect x="40" y="61" width="48" height="13" rx="2" fill="#4f7c8a" stroke="#2c4d59" strokeWidth="1.8" />
            {/* Open notebook & fountain pen */}
            <path d="M108 118 L156 106 L210 116 L162 132 Z" fill="#fbfaf6" stroke="#6f5a46" strokeWidth="2" />
            <line x1="158" y1="107" x2="159" y2="131" stroke="#c8bba4" strokeWidth="1.4" />
            <path d="M174 114 L198 92" stroke="#1c2541" strokeWidth="2.8" strokeLinecap="round" />
          </>
        );

      case "craft":
        return (
          <>
            <defs>
              <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1c2541" />
                <stop offset="100%" stopColor="#2b3860" />
              </linearGradient>
              <radialGradient id={`${id}-amber`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#f3d284" stopOpacity="0.6" />
                <stop offset="100%" stopColor="#f3d284" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="260" height="150" fill={`url(#${id}-bg)`} />
            {/* Subtle drafting grid */}
            <g stroke="#8aa3c7" strokeWidth="0.7" opacity="0.22">
              <line x1="0" y1="30" x2="260" y2="30" />
              <line x1="0" y1="60" x2="260" y2="60" />
              <line x1="0" y1="90" x2="260" y2="90" />
              <line x1="65" y1="0" x2="65" y2="150" />
              <line x1="130" y1="0" x2="130" y2="150" />
              <line x1="195" y1="0" x2="195" y2="150" />
            </g>
            <circle cx="130" cy="64" r="52" fill={`url(#${id}-amber)`} />
            <rect x="44" y="24" width="172" height="92" rx="6" fill="#233252" stroke="#e4ba6c" strokeWidth="2" />
            <path d="M74 84 L106 50 L138 72 L176 42" fill="none" stroke="#e4ba6c" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="74" cy="84" r="4" fill="#ffe7a6" />
            <circle cx="106" cy="50" r="4" fill="#ffe7a6" />
            <circle cx="138" cy="72" r="4" fill="#ffe7a6" />
            <circle cx="176" cy="42" r="4" fill="#ffe7a6" />
            <rect y="116" width="260" height="34" fill="#b88f64" />
            <path d="M188 128 L202 98 L216 128" fill="none" stroke="#e4ba6c" strokeWidth="2.6" strokeLinecap="round" />
          </>
        );

      case "ritual":
        return (
          <>
            <defs>
              <linearGradient id={`${id}-dusk`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2b3860" />
                <stop offset="60%" stopColor="#4c5c7a" />
                <stop offset="100%" stopColor="#d7936e" />
              </linearGradient>
              <radialGradient id={`${id}-lantern`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffe599" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#e5a23e" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="260" height="150" fill={`url(#${id}-dusk)`} />
            <path d="M0 108 Q80 92 156 106 T260 98 L260 150 L0 150 Z" fill="#2f3e52" />
            <ellipse cx="86" cy="128" rx="22" ry="7" fill="#5e6d82" />
            <ellipse cx="144" cy="134" rx="26" ry="8" fill="#5e6d82" />
            <ellipse cx="204" cy="126" rx="20" ry="6" fill="#5e6d82" />
            <circle cx="130" cy="64" r="44" fill={`url(#${id}-lantern)`} />
            <path d="M130 22 L130 34" stroke="#e4ba6c" strokeWidth="2.5" strokeLinecap="round" />
            <rect x="118" y="34" width="24" height="5" rx="2" fill="#8b6343" stroke="#3c2a1d" strokeWidth="1.8" />
            <path d="M116 39 L144 39 L149 58 L142 78 L118 78 L111 58 Z" fill="#ffe082" stroke="#5f432d" strokeWidth="2.2" />
            <rect x="119" y="78" width="22" height="5" rx="2" fill="#8b6343" stroke="#3c2a1d" strokeWidth="1.8" />
            <path d="M130 47 C130 47 137 56 136 64 C135 69 132.5 72 130 72 C127.5 72 125 69 124 64 C123 56 130 47 130 47 Z" fill="#ff871f" />
          </>
        );

      case "desk":
        return (
          <>
            <defs>
              <radialGradient id={`${id}-desk-glow`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffe9a6" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#ffe9a6" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="260" height="150" fill="#dce8ef" />
            <rect y="98" width="260" height="52" fill="#cfa87c" />
            <circle cx="204" cy="40" r="36" fill={`url(#${id}-desk-glow)`} />
            <path d="M188 98 L200 44 L218 44" fill="none" stroke="#5b4838" strokeWidth="4" strokeLinecap="round" />
            <path d="M184 48 L224 48 L215 30 L193 30 Z" fill="#d99a3e" stroke="#6b4a20" strokeWidth="2" />
            <path d="M46 116 L108 106 L160 116 L100 132 Z" fill="#fffdf6" stroke="#786049" strokeWidth="2" />
            <rect x="172" y="92" width="22" height="22" rx="4" fill="#6b9479" stroke="#3c5a46" strokeWidth="2" />
            <path d="M179 86 Q176 78 182 72 M186 86 Q190 79 185 73" fill="none" stroke="#9e907e" strokeWidth="2" strokeLinecap="round" />
          </>
        );

      case "rain":
        return (
          <>
            <rect width="260" height="150" fill="#5e7985" />
            <rect x="34" y="16" width="192" height="106" rx="4" fill="#89a8b5" stroke="#534031" strokeWidth="6" />
            <line x1="130" y1="16" x2="130" y2="122" stroke="#534031" strokeWidth="4" />
            <line x1="34" y1="68" x2="226" y2="68" stroke="#534031" strokeWidth="4" />
            <g stroke="#e6f2f6" strokeWidth="1.8" strokeLinecap="round" opacity="0.82">
              <line x1="60" y1="26" x2="52" y2="44" />
              <line x1="94" y1="32" x2="86" y2="54" />
              <line x1="160" y1="24" x2="152" y2="46" />
              <line x1="196" y1="44" x2="188" y2="66" />
              <line x1="78" y1="78" x2="70" y2="98" />
              <line x1="176" y1="80" x2="168" y2="104" />
            </g>
            <rect y="122" width="260" height="28" fill="#c79e72" />
            <ellipse cx="176" cy="124" rx="16" ry="7" fill="#d97a4a" stroke="#6d3a20" strokeWidth="2" />
          </>
        );

      case "night":
        return (
          <>
            <rect width="260" height="150" fill="#1e2f44" />
            <circle cx="52" cy="30" r="2" fill="#ffe699" />
            <circle cx="196" cy="24" r="2.2" fill="#ffe699" />
            <circle cx="144" cy="42" r="1.5" fill="#fff7d6" />
            <circle cx="222" cy="54" r="1.7" fill="#ffe699" />
            <path d="M98 22 A18 18 0 1 0 98 54 A14 14 0 1 1 98 22 Z" fill="#fae095" />
            <path d="M0 112 Q70 84 140 104 T260 96 L260 150 L0 150 Z" fill="#2c4459" />
            <rect x="82" y="96" width="96" height="44" rx="6" fill="#3a5266" stroke="#85a2b8" strokeWidth="2" />
            <rect x="92" y="104" width="76" height="26" rx="3" fill="#ffe69c" opacity="0.85" />
          </>
        );

      case "bridge":
        return (
          <>
            <rect width="260" height="150" fill="#dce8ef" />
            <path d="M0 90 Q130 68 260 88 L260 150 L0 150 Z" fill="#7aa8b8" opacity="0.7" />
            <path d="M46 112 Q130 72 214 112" fill="none" stroke="#8c623d" strokeWidth="12" strokeLinecap="round" />
            <path d="M56 102 Q130 66 204 102" fill="none" stroke="#a6784e" strokeWidth="3" />
            <circle cx="130" cy="36" r="22" fill="#ffd97d" opacity="0.85" />
          </>
        );

      case "hearth":
        return (
          <>
            <defs>
              <radialGradient id={`${id}-fire`} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ff9f1c" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#ff9f1c" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="260" height="150" fill="#3d2f2b" />
            <rect x="64" y="34" width="132" height="96" rx="14" fill="#6b4e3e" stroke="#453024" strokeWidth="4" />
            <path d="M92 130 L92 78 A38 38 0 0 1 168 78 L168 130 Z" fill="#241914" />
            <circle cx="130" cy="108" r="32" fill={`url(#${id}-fire)`} />
            <path d="M130 78 C130 78 146 98 144 112 C142 122 136 126 130 126 C124 126 118 122 116 112 C114 98 130 78 130 78 Z" fill="#ff881a" />
            <path d="M130 94 C130 94 138 106 137 114 C136 120 133 123 130 123 C127 123 124 120 123 114 C122 106 130 94 130 94 Z" fill="#fff2b2" />
          </>
        );

      case "trail":
      case "wandering":
      default:
        return (
          <>
            <defs>
              <linearGradient id={`${id}-trail-sky`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d7e4ef" />
                <stop offset="100%" stopColor="#f3ede1" />
              </linearGradient>
            </defs>
            <rect width="260" height="150" fill={`url(#${id}-trail-sky)`} />
            <path d="M0 96 Q74 62 146 84 T260 72 L260 150 L0 150 Z" fill="#8eaac0" opacity="0.55" />
            <path d="M0 116 Q88 94 172 112 T260 100 L260 150 L0 150 Z" fill="#326778" opacity="0.35" />
            <path d="M30 150 Q110 114 132 104 T206 72" fill="none" stroke="#f5e6c4" strokeWidth="16" strokeLinecap="round" />
            <polygon points="44,98 56,64 68,98" fill="#3c6258" />
            <polygon points="196,86 210,48 224,86" fill="#2c4d4a" />
            <circle cx="182" cy="34" r="16" fill="#fae29c" opacity="0.88" />
          </>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 260 150"
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden="true"
    >
      {renderScene()}
    </svg>
  );
};

export default SceneArtSvg;
