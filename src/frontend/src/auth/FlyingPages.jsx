import { useEffect, useRef } from 'react';
import { createPages, drawFlyingPages } from './flyingPages.js';

const FRAME_MS = 30;
const STILL_SECONDS = 6;

function prefersStill(query) {
  return Boolean(query?.matches) || document.documentElement.dataset.motion === 'reduced';
}

/* Fills its positioned parent; heroRef marks the area left uncovered by the form. */
export default function FlyingPages({ heroRef }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current, hero = heroRef.current, ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let pages = createPages(), frame = 0, painted = 0, active = true;

    // The page clock keeps the spiral continuous between /login and /register.
    function paint(now = performance.now()) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      painted = now;
      drawFlyingPages(ctx, { width, height, pages,
        hero: { width: hero.clientWidth, height: hero.clientHeight, titleTop: hero.firstElementChild.offsetTop },
        seconds: STILL_SECONDS + (prefersStill(query) ? 0 : now / 1000) });
    }
    function tick(now) {
      if (!prefersStill(query) && now - painted >= FRAME_MS) paint(now);
      frame = requestAnimationFrame(tick);
    }

    const observer = new ResizeObserver(() => paint());
    observer.observe(canvas);
    observer.observe(hero);
    const repaint = () => paint();
    query?.addEventListener('change', repaint);
    document.fonts?.load('500 26px Newsreader').then(() => {
      if (!active) return;
      pages = createPages();
      paint();
    }).catch(() => {});
    paint();
    frame = requestAnimationFrame(tick);
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      query?.removeEventListener('change', repaint);
    };
  }, [heroRef]);

  return <canvas ref={canvasRef} className="login-art" aria-hidden="true" />;
}
