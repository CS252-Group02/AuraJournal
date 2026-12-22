let sound;

export function playPageTurn() {
  if (typeof Audio === 'undefined') return;
  try {
    sound ??= new Audio('/page-turn.mp3');
    sound.volume = 0.45;
    sound.currentTime = 0;
    sound.play().catch(() => {}); // Browsers may block playback before interaction.
  } catch {
    // Navigation must work even when media playback is unavailable.
  }
}
