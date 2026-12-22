export const LUMI_POSES = {
  guide: {
    id: 'guide',
    fileName: 'lumi-guide.svg',
    label: 'First-Time Guide',
    category: 'Core',
    usage: 'First-time onboarding tour & welcome tooltips',
  },
  quote: {
    id: 'quote',
    fileName: 'lumi-quote.svg',
    label: 'Quote of the Day',
    category: 'Core',
    usage: 'Daily reflection quote card in the bottom-left book corner',
  },
  streak: {
    id: 'streak',
    fileName: 'lumi-streak.svg',
    label: 'Streak Celebration',
    category: 'Core',
    usage: 'Post-entry streak ignition & milestone celebration',
  },
  reminder: {
    id: 'reminder',
    fileName: 'lumi-reminder.svg',
    label: 'Gentle Reminder',
    category: 'Core',
    usage: 'Soft daytime nudge to capture a thought',
  },
  reading: {
    id: 'reading',
    fileName: 'lumi-reading.svg',
    label: 'Reading & Journaling',
    category: 'Core',
    usage: 'Default calm state while browsing History or reading past entries',
  },
  sleepy: {
    id: 'sleepy',
    fileName: 'lumi-sleepy.svg',
    label: 'Sleepy / Idle',
    category: 'Core',
    usage: "Idle state or late-night waiting for today's first entry",
  },
  listening: {
    id: 'listening',
    fileName: 'lumi-listening.svg',
    label: 'Voice Listening',
    category: 'New',
    usage: 'Active microphone recording state',
  },
  writing: {
    id: 'writing',
    fileName: 'lumi-writing.svg',
    label: 'Writing with Quill',
    category: 'New',
    usage: 'Active typing, drafting, or autosaving an entry',
  },
  thinking: {
    id: 'thinking',
    fileName: 'lumi-thinking.svg',
    label: 'Reflecting / AI Insight',
    category: 'New',
    usage: 'Reflect tab & loading AI summaries or mood patterns',
  },
  recap: {
    id: 'recap',
    fileName: 'lumi-recap.svg',
    label: 'Annual Recap Star',
    category: 'New',
    usage: 'Annual Recap book cover, scratch-card reveal, and milestones',
  },
  'cozy-tea': {
    id: 'cozy-tea',
    fileName: 'lumi-cozy-tea.svg',
    label: 'Cozy Tea Wind-Down',
    category: 'New',
    usage: 'Evening mode, ambient audio playback, or post-entry calm',
  },
  'streak-nudge': {
    id: 'streak-nudge',
    fileName: 'lumi-streak-nudge.svg',
    label: 'Gentle Streak Nudge',
    category: 'New',
    usage: "Evening reminder when today's streak lantern is still dim",
  },
};

export const DEFAULT_QUOTES = [
  {
    text: 'Small pages written honestly become the quiet landmarks of a year.',
    author: "Lumi's Margin Note",
  },
  {
    text: 'You do not need the whole story tonight—one true sentence is enough.',
    author: 'AuraJournal',
  },
  {
    text: 'Notice one ordinary detail that made today feel softer than yesterday.',
    author: 'Daily Prompt',
  },
  {
    text: 'Rest is part of the rhythm, not an interruption to it.',
    author: 'Evening Note',
  },
];

export const DEFAULT_TOUR_STEPS = [
  {
    id: 'welcome',
    title: 'Welcome to your quiet book',
    body: "I'm Lumi. I'll sit softly in the bottom-left margin with a daily quote and gentle reminders whenever you need them.",
    pose: 'guide',
  },
  {
    id: 'voice',
    title: 'Speak or write effortlessly',
    body: "Tap the navy microphone in the bottom-right corner whenever you'd rather talk out your day—I'll listen along.",
    pose: 'listening',
    targetSelector: "[data-tour='mic-button']",
  },
  {
    id: 'tabs',
    title: 'Flip through Today, History & Reflect',
    body: 'Use the paper tabs along the right edge to revisit past calendar pages or uncover gentle reflections.',
    pose: 'reading',
    targetSelector: "[data-tour='book-tabs']",
  },
];

/**
 * Resolve the active Lumi pose from journaling state and time of day.
 */
export function resolveLumiPose({
  isRecording = false,
  isWriting = false,
  isReflecting = false,
  mode = 'quote',
  cardOpen = false,
  hasEntryToday = false,
  streakDays = 0,
  hour = new Date().getHours(),
} = {}) {
  if (isRecording) return 'listening';
  if (isReflecting) return 'thinking';
  if (isWriting) return 'writing';
  if (mode === 'streak') return 'streak';
  if (mode === 'recap') return 'recap';
  if (mode === 'reminder') {
    return !hasEntryToday && hour >= 20 ? 'streak-nudge' : 'reminder';
  }
  if (cardOpen && mode === 'quote') return 'quote';
  if (!hasEntryToday) {
    return streakDays > 0 && hour >= 20 ? 'streak-nudge' : 'sleepy';
  }
  if (hour >= 21) return 'cozy-tea';
  return 'reading';
}

export const LUMI_REACTIONS = [
  { kind: 'heart', symbol: '♥', label: 'Pat Lumi', note: 'Lumi wiggles happily!' },
  { kind: 'sparkle', symbol: '✦', label: 'Sparkle', note: 'Lantern glow boosted!' },
  { kind: 'cheer', symbol: '♪', label: 'Warm Tea', note: 'Cozy chamomile vibes!' },
  { kind: 'leaf', symbol: '✿', label: 'Leaf Boop', note: 'Leaf sprout perks up!' },
];

export function resolvePageWhisper({
  currentPath = '/',
  sleepPhase = 'awake',
  isRecording = false,
  isWriting = false,
  isReflecting = false,
  hasEntryToday = false,
  streakDays = 0,
} = {}) {
  if (sleepPhase === 'sleeping') return 'Zzz… tap gently to wake Lumi';
  if (sleepPhase === 'drowsy') return 'Getting sleepy… tap for a cozy note';
  if (isRecording) return "I'm listening right beside you ♪";
  if (isWriting) return 'Cheering on every word ✦';
  if (isReflecting) return 'Gathering gentle patterns for you';

  const normalized = String(currentPath || '/').replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/today') {
    if (!hasEntryToday) {
      return streakDays > 0
        ? `${streakDays}-day lantern glows — write a tiny note!`
        : "Today's page is ready whenever you are";
    }
    return "Lovely work today — tap me for a cheer!";
  }
  if (normalized.startsWith('/history') || normalized.startsWith('/calendar')) {
    return 'Revisiting favorite memories together';
  }
  if (normalized.startsWith('/reflect') || normalized.startsWith('/reflection-chat')) {
    return 'Quiet thoughts become clearer here';
  }
  if (normalized.startsWith('/journal')) {
    return 'Turning through your journal pages';
  }
  if (normalized.startsWith('/recap')) {
    return 'Look how bright your year has been!';
  }
  if (normalized.startsWith('/settings')) {
    return 'Tidying up your cozy nook';
  }
  return 'Tap Lumi for a cozy note ♥';
}

export const IDLE_SLEEP_MIN_MS = 25000;
export const IDLE_SLEEP_MAX_MS = 45000;

/**
 * Return a random integer delay in [25000, 45000] ms before idle Lumi grows drowsy.
 */
export function randomIdleSleepDelayMs(rng = Math.random) {
  const sample = typeof rng === 'function' ? Number(rng()) : Math.random();
  const clamped = Number.isFinite(sample) ? Math.min(Math.max(sample, 0), 1) : 0;
  const span = IDLE_SLEEP_MAX_MS - IDLE_SLEEP_MIN_MS + 1;
  return Math.min(IDLE_SLEEP_MAX_MS, IDLE_SLEEP_MIN_MS + Math.floor(clamped * span));
}
