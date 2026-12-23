import type { MemoirChapter } from "./types";

// The service emits one absolute cubic segment per pair of waypoints.
// Measure using the browser's own SVG metric, just like getPointAtLength.
export function measureTrail(chapter: MemoirChapter): MemoirChapter {
  if (chapter.arcs.length < 2) return chapter;
  const segments = chapter.pathD.split(/(?=[CLQ])/);
  if (segments.length !== chapter.arcs.length) return chapter;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", chapter.pathD);
  const length = path.getTotalLength();
  if (!length) return chapter;
  return { ...chapter, arcs: chapter.arcs.map((arc, i) => {
    if (i === 0) return { ...arc, pathT: 0 };
    if (i === segments.length - 1) return { ...arc, pathT: 1 };
    path.setAttribute("d", segments.slice(0, i + 1).join(""));
    return { ...arc, pathT: path.getTotalLength() / length };
  }) };
}
