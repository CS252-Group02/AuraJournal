import { useCallback, useEffect, useRef, useState } from "react";
import type { MapCamera, ZoomTier } from "./types";

export const MAP_WIDTH = 1200;
export const MAP_HEIGHT = 620;
export const MIN_ZOOM = 1.0;
export const MAX_ZOOM = 3.6;

export function getZoomTier(zoom: number): ZoomTier {
  if (zoom >= 2.75) return "cluster";
  if (zoom >= 1.45) return "neighborhood";
  return "overview";
}

export function clampCamera(cam: MapCamera): MapCamera {
  const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
  if (z <= 1.001) return { x: 0, y: 0, zoom: 1.0 };
  const padX = 56;
  const padY = 36;
  const minX = MAP_WIDTH * (1 - z) - padX;
  const maxX = padX;
  const minY = MAP_HEIGHT * (1 - z) - padY;
  const maxY = padY;
  return {
    x: Math.max(minX, Math.min(maxX, cam.x)),
    y: Math.max(minY, Math.min(maxY, cam.y)),
    zoom: z,
  };
}

function isDomReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement?.getAttribute("data-motion") === "reduced") {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

/**
 * Google Maps–style damped camera controller for the 1200x620 open-book canvas.
 * Supports wheel-zoom toward cursor, free drag/pan, smooth flyTo presets,
 * immediate snap under reduced motion, and continuous zoom updates for counter-scaling pins (`1 / zoom`).
 */
export function useMapCamera(
  onZoomChange?: (zoom: number, tier: ZoomTier) => void,
  reducedMotion = false
) {
  const currentRef = useRef<MapCamera>({ x: 0, y: 0, zoom: 1.0 });
  const targetRef = useRef<MapCamera>({ x: 0, y: 0, zoom: 1.0 });
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(0);

  const [camera, setCamera] = useState<MapCamera>({ x: 0, y: 0, zoom: 1.0 });
  const [tier, setTier] = useState<ZoomTier>("overview");

  const snapToTarget = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const next = { ...targetRef.current };
    currentRef.current = next;
    setCamera(next);
    const nextTier = getZoomTier(next.zoom);
    setTier((prev) => (prev === nextTier ? prev : nextTier));
    onZoomChange?.(next.zoom, nextTier);
  }, [onZoomChange]);

  const startLoop = useCallback(() => {
    if (reducedMotion || isDomReducedMotion()) {
      snapToTarget();
      return;
    }
    if (rafRef.current !== null) return;
    lastTsRef.current = performance.now();

    const tick = (now: number) => {
      if (reducedMotion || isDomReducedMotion()) {
        snapToTarget();
        return;
      }
      const dt = Math.min(0.05, (now - lastTsRef.current) / 1000);
      lastTsRef.current = now;
      const alpha = 1 - Math.exp(-11 * dt);

      const cur = currentRef.current;
      const tgt = targetRef.current;

      const nx = cur.x + (tgt.x - cur.x) * alpha;
      const ny = cur.y + (tgt.y - cur.y) * alpha;
      const nz = cur.zoom + (tgt.zoom - cur.zoom) * alpha;

      const done =
        Math.abs(tgt.x - nx) < 0.0005 &&
        Math.abs(tgt.y - ny) < 0.0005 &&
        Math.abs(tgt.zoom - nz) < 0.0005;

      const next: MapCamera = done ? { ...tgt } : { x: nx, y: ny, zoom: nz };
      currentRef.current = next;
      setCamera(next);

      const nextTier = getZoomTier(next.zoom);
      setTier((prev) => (prev === nextTier ? prev : nextTier));
      onZoomChange?.(next.zoom, nextTier);

      if (!done) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [onZoomChange, reducedMotion, snapToTarget]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const flyToPoint = useCallback(
    (worldX: number, worldY: number, zoom = 2.25) => {
      const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
      targetRef.current = clampCamera({
        x: MAP_WIDTH / 2 - worldX * z,
        y: MAP_HEIGHT / 2 - worldY * z,
        zoom: z,
      });
      startLoop();
    },
    [startLoop]
  );

  const resetToOverview = useCallback(() => {
    targetRef.current = { x: 0, y: 0, zoom: 1.0 };
    startLoop();
  }, [startLoop]);

  const resetImmediate = useCallback(() => {
    targetRef.current = { x: 0, y: 0, zoom: 1.0 };
    snapToTarget();
  }, [snapToTarget]);

  const zoomAtStagePoint = useCallback(
    (stageX: number, stageY: number, factor: number) => {
      const t = targetRef.current;
      const wx = (stageX - t.x) / t.zoom;
      const wy = (stageY - t.y) / t.zoom;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.zoom * factor));
      targetRef.current = clampCamera({
        x: stageX - wx * nextZoom,
        y: stageY - wy * nextZoom,
        zoom: nextZoom,
      });
      startLoop();
    },
    [startLoop]
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      const t = targetRef.current;
      if (t.zoom <= 1.02) return;
      targetRef.current = clampCamera({
        x: t.x + dx,
        y: t.y + dy,
        zoom: t.zoom,
      });
      startLoop();
    },
    [startLoop]
  );

  return {
    camera,
    tier,
    flyToPoint,
    resetToOverview,
    resetImmediate,
    zoomAtStagePoint,
    panBy,
  };
}
