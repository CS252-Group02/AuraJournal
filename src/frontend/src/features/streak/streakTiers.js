/**
 * Duolingo-inspired streak milestone tiers for StreakCelebrationModal and StreakLumiMascot.
 */

export const STREAK_TIERS = Object.freeze([
  Object.freeze({
    id: "spark",
    minDays: 1,
    badge: "FIRST SPARK",
    headline: "Page one ignited!",
    subline: "Your lantern caught its very first ember.",
    accentColor: "#ffb36b",
    secondaryColor: "#ffe2a8",
    glowColor: "rgba(255, 179, 107, 0.56)",
    particleCount: 36,
    particleStyle: "fireflies",
    chimeNotes: Object.freeze([523.25, 659.25, 783.99]),
  }),
  Object.freeze({
    id: "kindle",
    minDays: 2,
    badge: "FLAME GROWING",
    headline: "Keeping the lantern warm!",
    subline: "Steady daily pages are feeding the glow.",
    accentColor: "#ff9600",
    secondaryColor: "#ffd166",
    glowColor: "rgba(255, 150, 0, 0.64)",
    particleCount: 64,
    particleStyle: "embers",
    chimeNotes: Object.freeze([523.25, 659.25, 783.99, 1046.5]),
  }),
  Object.freeze({
    id: "blaze",
    minDays: 7,
    badge: "7-DAY BLAZE",
    headline: "A full week ablaze!",
    subline: "Seven days of reflection burning bright.",
    accentColor: "#ff5400",
    secondaryColor: "#ffb703",
    glowColor: "rgba(255, 84, 0, 0.7)",
    particleCount: 84,
    particleStyle: "spiral",
    chimeNotes: Object.freeze([523.25, 659.25, 783.99, 987.77, 1046.5]),
  }),
  Object.freeze({
    id: "supernova",
    minDays: 14,
    badge: "BLUE FLAME",
    headline: "Electric plasma streak!",
    subline: "Your habit burns hot enough to turn sapphire.",
    accentColor: "#38bdf8",
    secondaryColor: "#a855f7",
    glowColor: "rgba(56, 189, 248, 0.74)",
    particleCount: 104,
    particleStyle: "plasma",
    chimeNotes: Object.freeze([523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]),
  }),
  Object.freeze({
    id: "legend",
    minDays: 30,
    badge: "LEGENDARY FLAME",
    headline: "Unstoppable phoenix spirit!",
    subline: "Thirty days and beyond—radiant and unbreakable.",
    accentColor: "#ffd166",
    secondaryColor: "#f43f5e",
    glowColor: "rgba(255, 209, 102, 0.82)",
    particleCount: 130,
    particleStyle: "phoenix",
    chimeNotes: Object.freeze([523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0]),
  }),
]);

/**
 * Resolve the milestone tier for a given streak day count.
 *
 * @param {number} currentStreak
 * @returns {(typeof STREAK_TIERS)[number]}
 */
export function getStreakTier(currentStreak) {
  const days = Number.isFinite(currentStreak) ? Math.floor(currentStreak) : 1;
  if (days <= 1) return STREAK_TIERS[0];

  for (let i = STREAK_TIERS.length - 1; i >= 0; i -= 1) {
    if (days >= STREAK_TIERS[i].minDays) {
      return STREAK_TIERS[i];
    }
  }
  return STREAK_TIERS[0];
}
