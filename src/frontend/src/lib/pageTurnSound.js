function preload() {
  if (typeof Audio === 'undefined') return null;
  try {
    const player = new Audio();
    player.volume = 0.6;
    player.preload = 'auto';
    player.src = '/page-turn.mp3';
    return player;
  } catch {
    return null;
  }
}

const sound = preload();

export function playPageTurn() {
  if (!sound) return;
  try {
    if (sound.currentTime > 0) sound.currentTime = 0;
    sound.play().catch(() => {}); // Browsers may block playback before interaction.
  } catch {
    // Navigation must work even when media playback is unavailable.
  }
}
