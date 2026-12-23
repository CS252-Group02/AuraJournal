export type MemoirProgressMode = "recap" | "storybook";
export type MemoirProgressStage = "creation" | "toc" | "chapter";

export interface MemoirProgressSnapshot {
  version: 1;
  mode: MemoirProgressMode;
  recapSpread: number;
  recapElapsedMs: number;
  stage: MemoirProgressStage;
  bookBound: boolean;
  activeChapterIdx: number;
  viewingChapterIdx: number;
  unlockedChapterIdx: number;
  revealedCountByChapter: number[];
  walkProgress: number;
  storyCompleted: boolean;
  updatedAt: number;
}

const defaults: MemoirProgressSnapshot = {
  version: 1, mode: "recap", recapSpread: 0, recapElapsedMs: 0, stage: "creation", bookBound: false,
  activeChapterIdx: 0, viewingChapterIdx: 0, unlockedChapterIdx: 0,
  revealedCountByChapter: [], walkProgress: 0, storyCompleted: false, updatedAt: 0,
};

export function memoirProgressKey(userId: string, year: number) {
  return `aurajournal:memoir-progress:v1:${userId}:${year}`;
}

type UserId = string | null | undefined;

export function loadMemoirProgress(userId: UserId, year: number): MemoirProgressSnapshot | null {
  if (!userId) return null;
  try {
    const s = JSON.parse(localStorage.getItem(memoirProgressKey(userId, year)) ?? "null");
    if (s?.version !== 1 || !["recap", "storybook"].includes(s.mode) ||
        !["creation", "toc", "chapter"].includes(s.stage) ||
        typeof s.bookBound !== "boolean" || typeof s.storyCompleted !== "boolean" ||
        !Array.isArray(s.revealedCountByChapter) || !s.revealedCountByChapter.every(Number.isInteger) ||
        ![s.activeChapterIdx, s.viewingChapterIdx, s.unlockedChapterIdx, s.recapSpread].every(Number.isInteger) ||
        !Number.isFinite(s.updatedAt) || !Number.isFinite(s.walkProgress)) return null;
    return {
      ...s,
      recapSpread: Math.max(0, Math.min(4, s.recapSpread)),
      recapElapsedMs: Number.isFinite(s.recapElapsedMs) ? Math.max(0, Math.min(10000, s.recapElapsedMs)) : 0,
    };
  } catch { return null; }
}

export function saveMemoirProgress(userId: UserId, year: number,
  patch: Partial<Omit<MemoirProgressSnapshot, "version" | "updatedAt">>) {
  if (!userId) return;
  try {
    const data = { ...(loadMemoirProgress(userId, year) ?? defaults), ...patch,
      version: 1, updatedAt: Date.now() };
    localStorage.setItem(memoirProgressKey(userId, year), JSON.stringify(data));
  } catch { /* Browsing still works without storage. */ }
}

export function resetMemoirProgress(userId: UserId, year: number, mode: MemoirProgressMode) {
  saveMemoirProgress(userId, year, { ...defaults, mode, recapSpread: mode === "recap" ? 1 : 4 });
}

export function restartMemoirJourney(userId: UserId, year: number) {
  saveMemoirProgress(userId, year, {
    mode: "recap", recapSpread: 0, recapElapsedMs: 0, stage: "creation", bookBound: false, activeChapterIdx: 0,
    viewingChapterIdx: 0, unlockedChapterIdx: 0, revealedCountByChapter: [],
    walkProgress: 0, storyCompleted: false,
  });
}

export function clampMemoirProgress(snapshot: MemoirProgressSnapshot | null, counts: number[]) {
  const s = snapshot ?? defaults;
  const last = counts.length - 1;
  const index = (value: number) => Math.max(0, Math.min(last, Math.trunc(value) || 0));
  const activeChapterIdx = index(s.activeChapterIdx);
  const unlockedChapterIdx = Math.max(activeChapterIdx, index(s.unlockedChapterIdx));
  const viewingChapterIdx = Math.min(unlockedChapterIdx, index(s.viewingChapterIdx));
  const stage: MemoirProgressStage = last < 0 ? "toc" :
    s.bookBound ? (s.stage === "chapter" ? "chapter" : "toc") : "creation";
  const revealedCountByChapter = counts.map((count, i) =>
    Math.min(count, Math.max(i <= activeChapterIdx ? 1 : 0, Math.trunc(s.revealedCountByChapter[i]) || 0)));
  const storyCompleted = s.bookBound && s.storyCompleted && last >= 0 &&
    activeChapterIdx === last && revealedCountByChapter[last] === counts[last];
  return { stage, bookBound: stage !== "creation", activeChapterIdx, viewingChapterIdx,
    unlockedChapterIdx, revealedCountByChapter, storyCompleted,
    walkProgress: last < 0 ? 0 : Math.min(1, Math.max(0, s.walkProgress || 0)) };
}
