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
  perked = false,
  reacting = false,
  ambient = false,
  onClick,
  onHoverChange,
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

  const stateClasses = [
    'lumi-mascot-btn',
    squishing ? 'is-squishing' : '',
    perked ? 'is-perked' : '',
    reacting ? 'is-reacting' : '',
    paused ? 'is-paused' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className="lumi-mascot-stage" style={{ width: size, height: size }}>
      <span className={`lumi-lantern-aura${perked || reacting ? ' is-warm' : ''}`} aria-hidden="true" />
      {ambient && !paused && (
        <span className="lumi-ambient-sparkles" aria-hidden="true">
          <span className="lumi-ambient-dot lumi-ambient-dot--1" />
          <span className="lumi-ambient-dot lumi-ambient-dot--2" />
          <span className="lumi-ambient-dot lumi-ambient-dot--3" />
        </span>
      )}
      <span className="lumi-ground-shadow" aria-hidden="true" />
      <button
        type="button"
        onClick={handleClick}
        onMouseEnter={() => onHoverChange?.(true)}
        onMouseLeave={() => onHoverChange?.(false)}
        onFocus={() => onHoverChange?.(true)}
        onBlur={() => onHoverChange?.(false)}
        aria-label={ariaLabel ?? `Lumi mascot — ${meta.label}`}
        className={stateClasses}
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
