/**
 * Web Audio API synthesized Duolingo-inspired multi-stage streak sound effects.
 * Safe when AudioContext is missing or browser autoplay suspends audio.
 */

function scheduleSweep(ctx, startFreq, endFreq, startOffset, duration, type = "triangle", peakGain = 0.1) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + Math.min(0.025, duration * 0.35));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function scheduleTone(ctx, freq, startOffset, duration, type = "triangle", peakGain = 0.13) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.04);
}

function scheduleWhoosh(ctx, startOffset = 0) {
  // Soft filtered noise burst layered with a rising warm sweep
  const duration = 0.18;
  try {
    if (typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function" && typeof ctx.createBiquadFilter === "function") {
      const sampleRate = ctx.sampleRate || 44100;
      const frameCount = Math.max(1, Math.floor(sampleRate * duration));
      const buffer = ctx.createBuffer(1, frameCount, sampleRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < frameCount; i += 1) {
        channel[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      const start = ctx.currentTime + startOffset;
      filter.frequency.setValueAtTime(320, start);
      filter.frequency.exponentialRampToValueAtTime(1400, start + duration);
      filter.Q.value = 1.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(start);
      source.stop(start + duration + 0.02);
    }
  } catch {
    // Fallback gracefully to oscillator sweep below
  }
  scheduleSweep(ctx, 185, 490, startOffset, 0.16, "sine", 0.085);
}

/**
 * Play synchronized Duolingo-style streak celebration SFX.
 *
 * Stages:
 *  - t=0ms:    Ignition whoosh
 *  - t=120ms:  Counter pop/tick
 *  - t=160ms:  Ascending celebratory chime from tier.chimeNotes
 *  - t=420ms:  Today-stamp bell ping
 *
 * @param {Object} [options]
 * @param {Object} [options.tier]
 * @param {boolean} [options.soundEnabled=true]
 * @param {string} [options.soundUrl]
 * @param {typeof AudioContext} [options.AudioContextCtor]
 * @param {() => void} [options.onCleanup]
 * @returns {{ stop: () => void }}
 */
export function playStreakSound({
  tier,
  soundEnabled = true,
  soundUrl,
  AudioContextCtor,
  onCleanup,
} = {}) {
  if (soundEnabled === false) {
    return { stop: () => {} };
  }

  let stopped = false;
  let cleanedUp = false;
  let ctx = null;
  let audioEl = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
      } catch {
        // Ignore audio element cleanup errors
      }
      audioEl = null;
    }
    if (ctx) {
      try {
        if (typeof ctx.close === "function" && ctx.state !== "closed") {
          Promise.resolve(ctx.close()).catch(() => {});
        }
      } catch {
        // Ignore context close errors
      }
      ctx = null;
    }
    if (!cleanedUp) {
      cleanedUp = true;
      try {
        onCleanup?.();
      } catch {
        // Ignore callback errors
      }
    }
  };

  const playSynthesized = () => {
    if (stopped) return;
    try {
      const Ctor =
        AudioContextCtor ||
        (typeof globalThis !== "undefined" && (globalThis.AudioContext || globalThis.webkitAudioContext));
      if (!Ctor) return;

      ctx = new Ctor();
      if (ctx.state === "suspended" && typeof ctx.resume === "function") {
        Promise.resolve(ctx.resume()).catch(() => {});
      }

      // 1. Ignition whoosh (t = 0ms)
      scheduleWhoosh(ctx, 0);

      // 2. Counter pop / tick (t = 120ms)
      scheduleSweep(ctx, 640, 980, 0.12, 0.065, "triangle", 0.095);

      // 3. Ascending celebratory chime / fanfare (t = 160ms)
      const notes =
        Array.isArray(tier?.chimeNotes) && tier.chimeNotes.length
          ? tier.chimeNotes
          : [523.25, 659.25, 783.99, 1046.5];
      const step = tier?.id === "legend" ? 0.065 : tier?.id === "supernova" ? 0.072 : 0.08;
      notes.forEach((freq, idx) => {
        const isLast = idx === notes.length - 1;
        const offset = 0.16 + idx * step;
        const duration = isLast ? 0.36 : 0.15;
        scheduleTone(ctx, freq, offset, duration, "triangle", isLast ? 0.145 : 0.115);
        if (isLast || tier?.particleStyle === "phoenix" || tier?.particleStyle === "plasma") {
          scheduleTone(ctx, freq * 1.5, offset + 0.01, duration * 0.75, "sine", 0.045);
        }
      });

      // 4. Today-stamp bell ping (t = 420ms)
      const stampFreq = tier?.id === "legend" ? 1567.98 : 1318.51;
      scheduleTone(ctx, stampFreq, 0.42, 0.28, "sine", 0.11);
      scheduleTone(ctx, stampFreq * 2, 0.425, 0.16, "sine", 0.04);
    } catch {
      // Autoplay blocked or Web Audio unsupported
    }
  };

  if (soundUrl && typeof Audio !== "undefined") {
    try {
      audioEl = new Audio(soundUrl);
      const playPromise = audioEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          if (!stopped) playSynthesized();
        });
      }
      return { stop };
    } catch {
      // Fall through to synthesized sound
    }
  }

  playSynthesized();
  return { stop };
}
