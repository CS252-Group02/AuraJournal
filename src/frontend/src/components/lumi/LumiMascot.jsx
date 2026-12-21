import React, { useEffect, useRef, useState } from 'react';
import { LUMI_POSES } from './lumiPoses';

/**
 * Lightweight animated SVG Lumi renderer with mochi squish bounce,
 * grounded 3D contact shadow, and reduced-motion awareness.
 */
export function LumiMascot({
  pose = 'reading',
  size = 88,
  assetBasePath = '/lumi',
  paused = false,
  onClick,
  className = '',
  ariaLabel,
}) {
  const [squishing, setSquishing] = useState(false);
  const timerRef = useRef(null);
  const meta = LUMI_POSES[pose] ?? LUMI_POSES.reading;
  const src = `${assetBasePath.replace(/\/$/, '')}/${meta.fileName}`;

  useEffect(() => () => {
    if (timerRef.current && typeof window !== 'undefined') {
      window.clearTimeout(timerRef.current);
    }
  }, []);

  const handleClick = (event) => {
    if (typeof window !== 'undefined') {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
        || document.documentElement?.getAttribute('data-motion') === 'reduced';
      if (!reduced && !paused) {
        setSquishing(true);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setSquishing(false), 360);
      }
    }
    onClick?.(event);
  };

  return (
    <span className="lumi-mascot-stage" style={{ width: size, height: size }}>
      <span className="lumi-ground-shadow" aria-hidden="true" />
      <button
        type="button"
        onClick={handleClick}
        aria-label={ariaLabel ?? `Lumi mascot — ${meta.label}`}
        className={`lumi-mascot-btn ${squishing ? 'is-squishing' : ''} ${
          paused ? 'is-paused' : ''
        } ${className}`.trim()}
        style={{ width: size, height: size, cursor: onClick ? 'pointer' : 'default' }}
      >
        <img
          src={src}
          alt={meta.label}
          width={size}
          height={size}
          draggable={false}
          className="lumi-mascot-img"
        />
      </button>
    </span>
  );
}

export default LumiMascot;
