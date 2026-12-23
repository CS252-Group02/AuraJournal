export type DensityTier = "quiet" | "normal" | "packed";

export interface RecapMonthStat {
  shortLabel: string;
  month: string;
  entries: number;
  isPeak?: boolean;
}

export interface RecapDayRhythm {
  label: string;
  percent: number;
  isPrimary?: boolean;
}

export interface RecapCategory {
  id: string;
  name: string;
  percent: number;
  color: string;
  entryCount?: number;
}

export interface RecapPersona {
  archetype: string;
  comment: string;
  signatureTrait: string;
}

export interface RecapSeal {
  title: string;
  subtitle: string;
  badgeEmoji?: string;
}

export interface RecapData {
  year: number;
  subtitle: string;
  pagesWritten: number;
  daysShownUp: number;
  totalWords: number;
  yearCoveragePercent: number;
  avgWordsPerPage: number;
  activeMonthsCount: number;
  longestStreakDays: number;
  longestStreakRange: string;
  streakDayLabels: string[];
  monthlyStats: RecapMonthStat[];
  peakMonthSummary: string;
  favoriteHour: string;
  favoriteHourSubtitle: string;
  dayRhythm: RecapDayRhythm[];
  categories: RecapCategory[];
  persona: RecapPersona;
  seal: RecapSeal;
  chapterCount: number;
  recommendedTitles: string[];
}

export interface SideStory {
  id: string;
  date: string;
  title: string;
  excerpt: string;
  fullText: string[];
  mood: string;
  sceneType: string;
  imageUrl?: string | null;
  keepsakeScore: number;
  hasVoice?: boolean;
  voiceDuration?: string;
  /** Offset in logical map units from parent arc waypoint at 2x zoom */
  dx: number;
  dy: number;
  /** True if collapsed into the +N cluster bubble until 3x zoom or click */
  clustered?: boolean;
}

export interface ChapterArc {
  id: string;
  index: number;
  dateRange: string;
  title: string;
  caption: string;
  sceneType: string;
  imageUrl?: string | null;
  /** Normalized progress along SVG trail path [0..1] */
  pathT: number;
  /** Waypoint coordinates in 1200x620 logical space */
  x: number;
  y: number;
  /** Overview card center offset so cards never overlap */
  cardX: number;
  cardY: number;
  tiltDeg: number;
  density: DensityTier;
  totalEntries: number;
  heroStory?: SideStory;
  sideStories: SideStory[];
}

export interface MemoirChapter {
  id: string;
  roman: string;
  title: string;
  dateRange: string;
  entryCount: number;
  theme: "frost" | "spring" | "summer" | "amber" | "twilight";
  palette: [string, string, string];
  tags: string[];
  pathD: string;
  arcs: ChapterArc[];
}

export interface MapCamera {
  x: number;
  y: number;
  zoom: number;
}

export type ZoomTier = "overview" | "neighborhood" | "cluster";

export interface MemoirResponse {
  recap: RecapData;
  chapters: MemoirChapter[];
  savedTitle?: string | null;
  chapterTitlesSource?: "groq" | "fallback";
}

export interface ChapterTitlesResponse {
  titles: Record<string, string>;
  source: "groq" | "fallback";
  cached: boolean;
}
