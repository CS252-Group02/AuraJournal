import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LumiRecapSvg } from "./LumiRecapSvg";
import { MemoirEntryArt } from "./MemoirEntryArt";
import { MAP_HEIGHT, MAP_WIDTH, useMapCamera } from "./useMapCamera";
import type { ChapterArc, MemoirChapter, SideStory } from "./types";

const BASE_WALK_RATE = 0.063;

function spiderfyOffset(index: number, count: number): { dx: number; dy: number } {
  const columns = Math.min(7, count);
  const columnGap = count > 14 ? 62 : 70;
  const rowGap = count > 14 ? 40 : 54;
  const column = index % columns;
  const row = Math.floor(index / columns);
  return {
    dx: (column - (columns - 1) / 2) * columnGap,
    dy: (row - (Math.ceil(count / columns) - 1) / 2) * rowGap,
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

export interface MapZoomCanvasProps {
  chapter: MemoirChapter;
  revealedArcCount: number;
  activeArcIndex: number;
  initialWalkProgress?: number;
  storyCompleted?: boolean;
  isActiveChapter: boolean;
  walkSpeed?: number;
  reducedMotion?: boolean;
  isStoryPlaying?: boolean;
  onWalkProgress?: (segmentProgress: number) => void;
  onSelectStory: (story: SideStory, arc: ChapterArc) => void;
  onAdvanceLumi: () => void;
  onBackToContents: () => void;
  onZoomStateChange?: (isZoomed: boolean) => void;
}

/**
 * Google Maps–style three-tier semantic zoom for one chapter spread.
 * Includes atmospheric SVG backdrop, capped overview fireflies, SceneArtSvg cards & POI thumbs,
 * cluster expansion, forward-only Lumi trail walk, and clean chapter-switch camera reset (#0004).
 */
export const MapZoomCanvas: React.FC<MapZoomCanvasProps> = ({
  chapter,
  revealedArcCount,
  activeArcIndex,
  isActiveChapter,
  initialWalkProgress,
  storyCompleted = false,
  reducedMotion = false,
  walkSpeed = 1,
  isStoryPlaying = false,
  onWalkProgress,
  onSelectStory,
  onAdvanceLumi,
  onBackToContents,
  onZoomStateChange,
}) => {
  const skyGradId = `${useId().replace(/:/g, "")}-map-sky`;
  const viewportRef = useRef<HTMLDivElement>(null);
  const trailPathRef = useRef<SVGPathElement>(null);
  const lumiAnchorRef = useRef<HTMLButtonElement>(null);
  const lumiFlipRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const isReduced = Boolean(reducedMotion || isDomReducedMotion());

  const [stageScale, setStageScale] = useState(1);
  const [focusedArcId, setFocusedArcId] = useState<string | null>(null);
  const [expandedClusters, setExpandedClusters] = useState<Record<string, boolean>>({});

  const reportZoom = useCallback(
    (zoom: number) => {
      onZoomStateChange?.(zoom > 1.08);
      if (zoom < 1.15) setFocusedArcId(null);
    },
    [onZoomStateChange]
  );

  const {
    camera,
    tier,
    flyToPoint,
    resetToOverview,
    resetImmediate,
    zoomAtStagePoint,
    panBy,
  } = useMapCamera(reportZoom, isReduced);

  const focusedArc = useMemo(
    () => chapter.arcs.find((arc) => arc.id === focusedArcId) ?? null,
    [chapter.arcs, focusedArcId]
  );
  const showNeighborhood = camera.zoom >= 1.45;
  const showClustersExpanded = camera.zoom >= 2.75;
  const safeActiveIdx = Math.max(0, Math.min(chapter.arcs.length - 1, activeArcIndex));
  const liveArc = chapter.arcs[safeActiveIdx];

  // The parent keys each canvas by chapter. Capture the cursor once per mount.
  const initialWalkT = useRef(initialWalkProgress ??
    (chapter.arcs.length === 1 && isActiveChapter && !storyCompleted ? 0.08 : liveArc?.pathT ?? 0.12)).current;
  const walkProgressRef = useRef<number>(initialWalkT);
  const lastEmittedProgressRef = useRef<number>(initialWalkT);
  const lastLumiXRef = useRef<number>(liveArc?.x ?? 0);
  const [lumiPos, setLumiPos] = useState<{ x: number; y: number; flipX: boolean }>({
    x: liveArc?.x ?? 120,
    y: liveArc?.y ?? 310,
    flipX: false,
  });

  const positionLumiAtProgress = useCallback(
    (t: number, fallbackArc?: ChapterArc) => {
      const pathEl = trailPathRef.current;
      let nextX = fallbackArc?.x ?? 120;
      let nextY = fallbackArc?.y ?? 310;

      if (pathEl && typeof pathEl.getTotalLength === "function" && typeof pathEl.getPointAtLength === "function") {
        const totalLen = pathEl.getTotalLength();
        if (totalLen > 0) {
          const pt = pathEl.getPointAtLength(totalLen * Math.max(0, Math.min(1, t)));
          nextX = pt.x;
          nextY = pt.y;
        }
      }

      let flipX = false;
      if (Math.abs(nextX - lastLumiXRef.current) > 0.3) {
        flipX = nextX < lastLumiXRef.current;
        lastLumiXRef.current = nextX;
      }

      if (lumiAnchorRef.current) {
        lumiAnchorRef.current.style.left = `${nextX}px`;
        lumiAnchorRef.current.style.top = `${nextY}px`;
      }
      if (lumiFlipRef.current) {
        lumiFlipRef.current.style.transform = flipX ? "scaleX(-1)" : "scaleX(1)";
      }
      return { x: nextX, y: nextY, flipX };
    },
    []
  );

  // Bug #0004 fix: reset camera, focused arc, expanded clusters & walk cursor cleanly on chapter switch
  useEffect(() => {
    resetImmediate();
    setFocusedArcId(null);
    setExpandedClusters({});
    const startT = initialWalkT;
    walkProgressRef.current = startT;
    lastEmittedProgressRef.current = startT;
    lastLumiXRef.current = chapter.arcs[0]?.x ?? 0;
    setLumiPos(positionLumiAtProgress(startT, chapter.arcs[0]));
  }, [chapter.id, chapter.arcs, positionLumiAtProgress, resetImmediate]);

  // Sync walk progress forward when user manually clicks Lumi or "Next Arc ->"
  useEffect(() => {
    if (!liveArc) return;
    if (safeActiveIdx > 0 && liveArc.pathT > walkProgressRef.current) {
      walkProgressRef.current = liveArc.pathT;
      lastEmittedProgressRef.current = liveArc.pathT;
    }
    setLumiPos(positionLumiAtProgress(walkProgressRef.current, liveArc));
  }, [liveArc, positionLumiAtProgress]);

  const visibleCount = chapter.arcs.length === 1 && isActiveChapter && !storyCompleted && !isReduced &&
    (initialWalkProgress ?? initialWalkT) < 1 ? 0 : revealedArcCount;
  const isWalkingNow =
    !storyCompleted &&
    isActiveChapter &&
    isStoryPlaying &&
    !isReduced &&
    camera.zoom <= 1.08 &&
    chapter.arcs.length > 0;

  // Forward-only Lumi trail walk loop
  useEffect(() => {
    if (!isWalkingNow) return;
    const lastArcT = chapter.arcs[chapter.arcs.length - 1]?.pathT ?? 1;
    if (walkProgressRef.current >= lastArcT) return;

    let rafId = 0;
    let cancelled = false;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      if (walkProgressRef.current < lastArcT) {
        const previous = walkProgressRef.current;
        walkProgressRef.current = Math.min(lastArcT, walkProgressRef.current + dt * BASE_WALK_RATE * walkSpeed);
        positionLumiAtProgress(walkProgressRef.current, liveArc);

        const progress = walkProgressRef.current;
        const arrived = chapter.arcs.some(arc => previous < arc.pathT && progress >= arc.pathT);
        if (arrived || progress - lastEmittedProgressRef.current >= 0.004) {
          lastEmittedProgressRef.current = progress;
          // Commit the card before the browser paints the waypoint frame.
          if (arrived) flushSync(() => onWalkProgress?.(progress));
          else onWalkProgress?.(progress);
        }

        if (!cancelled && walkProgressRef.current < lastArcT) {
          rafId = requestAnimationFrame(step);
        }
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [chapter.arcs, isWalkingNow, liveArc, onWalkProgress, positionLumiAtProgress, walkSpeed]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const updateScale = () => {
      const width = viewport.getBoundingClientRect().width;
      if (width > 0) setStageScale(width / MAP_WIDTH);
    };
    updateScale();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const stageX = ((event.clientX - rect.left) / rect.width) * MAP_WIDTH;
      const stageY = ((event.clientY - rect.top) / rect.height) * MAP_HEIGHT;
      zoomAtStagePoint(stageX, stageY, Math.exp(-event.deltaY * 0.0018));
    };
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleWheel);
  }, [zoomAtStagePoint]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || camera.zoom <= 1.15) return;
      event.preventDefault();
      resetToOverview();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [camera.zoom, resetToOverview]);

  const handlePointerDown: React.PointerEventHandler<HTMLDivElement> = (event) => {
    if (camera.zoom <= 1.03) return;
    if ((event.target as HTMLElement).closest("button, [data-interactive='true']")) return;
    dragRef.current = { active: true, lastX: event.clientX, lastY: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove: React.PointerEventHandler<HTMLDivElement> = (event) => {
    if (!dragRef.current.active || !viewportRef.current) return;
    const rect = viewportRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    panBy(
      (event.clientX - dragRef.current.lastX) * (MAP_WIDTH / rect.width),
      (event.clientY - dragRef.current.lastY) * (MAP_HEIGHT / rect.height)
    );
    dragRef.current.lastX = event.clientX;
    dragRef.current.lastY = event.clientY;
  };

  const endDrag: React.PointerEventHandler<HTMLDivElement> = () => {
    dragRef.current.active = false;
  };

  const [pal1, pal2, pal3] = chapter.palette;
  const isNightOrFrost = chapter.theme === "twilight" || chapter.theme === "frost";
  const tierLabel =
    tier === "cluster"
      ? "Deep Cluster Expansion"
      : tier === "neighborhood"
      ? "Neighborhood Zoom · Side Stories"
      : "Trail Overview";

  const focusArcAtZoom = (arc: ChapterArc) => {
    setFocusedArcId(arc.id);
    flyToPoint(arc.x, arc.y, 2.25);
  };

  return (
    <div
      ref={viewportRef}
      className={`lm-map-viewport tier-${tier}${isReduced ? " is-reduced-motion" : ""}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      style={
        {
          "--map-zoom": camera.zoom.toFixed(4),
          "--lumi-counter": Math.pow(camera.zoom, 0.72).toFixed(4),
          cursor: dragRef.current.active ? "grabbing" : camera.zoom > 1.04 ? "grab" : "default",
        } as React.CSSProperties
      }
    >
      <div className="lm-map-topbar">
        <div className="lm-map-breadcrumb">
          <button type="button" className="lm-crumb-btn" onClick={resetToOverview}>
            Ch. {chapter.roman} · {chapter.title}
          </button>
          {focusedArc && camera.zoom > 1.25 && (
            <>
              <span className="lm-crumb-sep">›</span>
              <span className="lm-crumb-active">{focusedArc.title}</span>
            </>
          )}
        </div>
        <div className="lm-map-topbar-right">
          <div className="lm-map-lod-chip">
            {camera.zoom.toFixed(1)}× · {tierLabel}
          </div>
          <button type="button" className="lm-map-contents-btn" onClick={onBackToContents}>
            Contents
          </button>
        </div>
      </div>

      <div
        className="lm-map-world"
        style={{
          width: MAP_WIDTH,
          height: MAP_HEIGHT,
          transform: `translate(${camera.x * stageScale}px, ${camera.y * stageScale}px) scale(${camera.zoom * stageScale})`,
          transformOrigin: "0 0",
        }}
      >
        <div className="lm-spine-gutter lm-map-spine-gutter" aria-hidden="true" />
        <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="lm-map-svg">
          <defs>
            <linearGradient id={skyGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={pal1} stopOpacity="0.72" />
              <stop offset="56%" stopColor="#fbfaf6" stopOpacity="0.96" />
              <stop offset="100%" stopColor={pal1} stopOpacity="0.46" />
            </linearGradient>
          </defs>

          <rect width={MAP_WIDTH} height={MAP_HEIGHT} fill={`url(#${skyGradId})`} />

          {/* Theme celestial backdrop */}
          {isNightOrFrost ? (
            <g opacity={chapter.theme === "twilight" ? 0.8 : 0.45}>
              <circle cx="156" cy="64" r="2" fill="#e4ba6c" />
              <circle cx="348" cy="48" r="1.6" fill="#fbfaf6" />
              <circle cx="542" cy="72" r="2.1" fill="#e4ba6c" />
              <circle cx="792" cy="54" r="1.8" fill="#fbfaf6" />
              <circle cx="1014" cy="68" r="2.2" fill="#e4ba6c" />
              {chapter.theme === "twilight" && (
                <path d="M1070 42 A14 14 0 1 0 1070 68 A11 11 0 1 1 1070 42 Z" fill="#f3d284" />
              )}
            </g>
          ) : (
            <circle cx="1040" cy="68" r="26" fill="#f3d284" opacity="0.42" />
          )}

          {/* Soft distant rolling hills */}
          <path
            d="M0 198 Q180 124 380 172 T780 156 T1200 184 L1200 620 L0 620 Z"
            fill={pal2}
            opacity="0.16"
          />
          <path
            d="M0 478 Q240 426 520 468 T1040 444 L1200 460 L1200 620 L0 620 Z"
            fill={pal2}
            opacity="0.18"
          />

          {/* Decorative miniature trees */}
          <g opacity="0.32" fill={pal3}>
            <polygon points="118,176 128,144 138,176" />
            <polygon points="134,182 142,158 150,182" />
            <polygon points="658,162 670,126 682,162" />
            <polygon points="1078,176 1090,138 1102,176" />
          </g>

          {/* Tier 2 Secondary Geometry: topographic contours & dotted side-spurs */}
          <g className={`lm-secondary-geom ${showNeighborhood ? "is-visible" : ""}`}>
            <path d="M48 250 Q260 198 460 240 T940 212 T1160 248" fill="none" stroke={pal3} strokeWidth="1" opacity="0.22" />
            <path d="M40 350 Q290 310 540 358 T1020 330 T1170 362" fill="none" stroke={pal3} strokeWidth="1" opacity="0.18" />
            <path d="M62 496 Q310 456 590 492 T1120 470" fill="none" stroke={pal3} strokeWidth="1" opacity="0.22" />
            {chapter.arcs.slice(0, revealedArcCount).map((arc) => (
              <g key={`spurs-${arc.id}`}>
                {arc.sideStories.map((story, storyIndex) => {
                  if (story.clustered && !showClustersExpanded && !expandedClusters[arc.id]) return null;
                  const offset = showClustersExpanded
                    ? spiderfyOffset(storyIndex, arc.sideStories.length)
                    : story;
                  return (
                    <line
                      key={`spur-${story.id}`}
                      x1={arc.x}
                      y1={arc.y}
                      x2={arc.x + offset.dx}
                      y2={arc.y + offset.dy}
                      className="lm-side-spur"
                      stroke={pal3}
                    />
                  );
                })}
              </g>
            ))}
          </g>

          {/* Main trail & waypoints */}
          <path d={chapter.pathD} className="lm-trail-halo" />
          <path ref={trailPathRef} d={chapter.pathD} className="lm-trail-base" stroke={pal3} />

          {chapter.arcs.map((arc, idx) => {
            const isRev = idx < visibleCount;
            return (
              <g key={`wp-${arc.id}`} transform={`translate(${arc.x}, ${arc.y})`}>
                <circle
                  r={isRev ? 14 : 9}
                  fill={isRev ? "rgba(229, 162, 62, 0.24)" : "rgba(90, 100, 122, 0.12)"}
                />
                <circle
                  r="6"
                  fill={isRev ? "#fbfaf6" : "#ebe6dc"}
                  stroke={isRev ? pal3 : "#9ea5b5"}
                  strokeWidth="2.4"
                />
              </g>
            );
          })}
        </svg>

        {chapter.arcs.map((arc, index) => {
          const revealed = index < visibleCount;
          const clusteredCount = arc.sideStories.filter((story) => story.clustered).length;
          const visibleStories = arc.sideStories.filter(
            (story) => !story.clustered || showClustersExpanded || expandedClusters[arc.id]
          );
          const hintLightsCount = Math.min(5, Math.max(3, Math.ceil(arc.totalEntries / 2)));

          return (
            <React.Fragment key={arc.id}>
              {/* Mount the authenticated artwork ahead of time. Reveal the same decoded image. */}
              <button
                type="button"
                data-interactive="true"
                hidden={!revealed}
                className={`lm-arc-overview-card ${showNeighborhood ? "is-faded" : ""}`}
                style={{
                  left: arc.cardX,
                  top: arc.cardY,
                  transform: `translate(-50%, -50%) rotate(${arc.tiltDeg}deg)`,
                }}
                onClick={() => focusArcAtZoom(arc)}
              >
                <div className="lm-arc-card-art">
                  <MemoirEntryArt imageUrl={arc.imageUrl ?? arc.heroStory?.imageUrl} sceneType={arc.sceneType} alt={arc.title} />
                </div>
                <div className="lm-arc-card-top">
                  <span className="lm-arc-date">{arc.dateRange}</span>
                  <span className="lm-arc-zoom-tag">Zoom +</span>
                </div>
                <strong className="lm-arc-title">{arc.title}</strong>
                <span className="lm-arc-count">
                  {arc.totalEntries} moments · {arc.density}
                </span>
              </button>

              {revealed && <>
              {/* Tier 1 Firefly Activity Hints */}
              {Array.from({ length: hintLightsCount }, (_, h) => {
                const ang = (h / hintLightsCount) * Math.PI * 2 - 0.5;
                const radius = 30 + (h % 2) * 12;
                const hx = Math.round(arc.x + Math.cos(ang) * radius);
                const hy = Math.round(arc.y + Math.sin(ang) * radius);
                return (
                  <button
                    key={`${arc.id}-firefly-${h}`}
                    type="button"
                    data-interactive="true"
                    className={`lm-firefly-hint ${showNeighborhood ? "is-faded" : ""}`}
                    style={{
                      left: hx,
                      top: hy,
                      animationDelay: `${(h * 0.35).toFixed(2)}s`,
                    }}
                    aria-label={`Zoom into ${arc.title}`}
                    onClick={() => focusArcAtZoom(arc)}
                  />
                );
              })}

              {/* Packed Arc +N Badge */}
              {clusteredCount > 0 && (
                <button
                  type="button"
                  data-interactive="true"
                  className={`lm-packed-hint-badge ${showNeighborhood ? "is-faded" : ""}`}
                  style={{ left: arc.x + 34, top: arc.y - 26 }}
                  aria-label={`Packed arc with ${arc.totalEntries} moments`}
                  onClick={() => focusArcAtZoom(arc)}
                >
                  +{arc.totalEntries}
                </button>
              )}

              {/* Tier 2 & 3 Counter-Scaled POI Pins with SceneArtSvg thumbnails */}
              {showNeighborhood &&
                visibleStories.map((story, storyIndex) => {
                  const offset = showClustersExpanded
                    ? spiderfyOffset(storyIndex, visibleStories.length)
                    : story;
                  return (
                    <button
                      key={story.id}
                      type="button"
                      data-interactive="true"
                      className={`lm-poi-pin map-pin-anchor ${story.clustered ? "is-quiet-note" : ""}`}
                      style={{ left: arc.x + offset.dx, top: arc.y + offset.dy }}
                      onClick={() => onSelectStory(story, arc)}
                    >
                      <span className="lm-poi-thumb">
                        <MemoirEntryArt imageUrl={story.imageUrl} sceneType={story.sceneType} alt={story.title} />
                      </span>
                      <span className="lm-poi-label">
                        <small>
                          {story.date}
                          {story.hasVoice ? " · 🎙" : ""}
                        </small>
                        <strong>{story.title}</strong>
                      </span>
                    </button>
                  );
                })}

              {/* Packed Arc Cluster Bubble (+N quiet notes) */}
              {showNeighborhood &&
                clusteredCount > 0 &&
                !showClustersExpanded &&
                !expandedClusters[arc.id] && (
                  <button
                    type="button"
                    data-interactive="true"
                    className="lm-cluster-bubble map-pin-anchor"
                    style={{ left: arc.x + 76, top: arc.y + 42 }}
                    onClick={() => {
                      setExpandedClusters((previous) => ({ ...previous, [arc.id]: true }));
                      setFocusedArcId(arc.id);
                      flyToPoint(arc.x + 18, arc.y + 12, 3.15);
                    }}
                  >
                    <span aria-hidden="true">✦</span>
                    <span>+{clusteredCount} quiet notes</span>
                  </button>
                )}
              </>}
            </React.Fragment>
          );
        })}

        {liveArc && (
          <button
            ref={lumiAnchorRef}
            type="button"
            data-interactive="true"
            className={`lm-map-lumi lm-lumi-walker map-pin-anchor ${isWalkingNow ? "is-walking" : ""}`}
            style={{ left: lumiPos.x, top: lumiPos.y }}
            disabled={!isActiveChapter || storyCompleted}
            aria-label={isActiveChapter ? "Help Lumi reveal the next arc" : "Lumi is waiting in the active chapter"}
            onClick={onAdvanceLumi}
          >
            <div
              ref={lumiFlipRef}
              className="lm-trail-lumi-flip"
              style={{ transform: lumiPos.flipX ? "scaleX(-1)" : "scaleX(1)" }}
            >
              <div className="lm-trail-lumi-body">
                <LumiRecapSvg
                  variant="lantern"
                  size={62}
                  reducedMotion={isReduced}
                  ariaLabel="Lumi on the story trail"
                />
              </div>
            </div>
          </button>
        )}
      </div>

      <div className="lm-map-hud-bottom">
        <div className="lm-map-hint-pill">
          Scroll to zoom · Click any Arc or light to explore · Drag when zoomed
        </div>
        <div className="lm-zoom-controls">
          {camera.zoom > 1.15 && (
            <button type="button" className="lm-zoom-reset" onClick={resetToOverview}>
              1× Back to Chapter
            </button>
          )}
          <div className="lm-zoom-pill">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => zoomAtStagePoint(MAP_WIDTH / 2, MAP_HEIGHT / 2, 0.78)}
            >
              −
            </button>
            <span>{camera.zoom.toFixed(1)}×</span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => zoomAtStagePoint(MAP_WIDTH / 2, MAP_HEIGHT / 2, 1.28)}
            >
              +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MapZoomCanvas;
