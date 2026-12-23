import { DEFAULT_MOOD_LEVEL, getMoodTrack, normalizeMoodLevel } from './musicCatalog.js';

const DEFAULT_CROSSFADE_MS = 1500;
const DEFAULT_PAUSE_FADE_MS = 150;
const RAMP_STEP_MS = 50;

function clampVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0.32;
  return Math.min(1, Math.max(0, numeric));
}

function defaultAudioCtor() {
  return typeof globalThis.Audio === 'function' ? globalThis.Audio : null;
}

function createDeck(AudioCtor) {
  if (!AudioCtor) return null;
  const audio = new AudioCtor();
  audio.loop = true;
  audio.preload = 'none';
  audio.volume = 0;
  return audio;
}

function isAutoplayError(error) {
  if (!error) return false;
  return error.name === 'NotAllowedError' || /notallowed|interact|autoplay/i.test(String(error.message || ''));
}

export function createMusicPlayer(options = {}) {
  const AudioCtor = options.AudioCtor ?? defaultAudioCtor();
  const crossfadeMs = Number.isFinite(options.crossfadeMs) ? Math.max(0, options.crossfadeMs) : DEFAULT_CROSSFADE_MS;
  const pauseFadeMs = Number.isFinite(options.pauseFadeMs) ? Math.max(0, options.pauseFadeMs) : DEFAULT_PAUSE_FADE_MS;

  const decks = [createDeck(AudioCtor), createDeck(AudioCtor)];
  let activeIndex = 0;
  let fadeTimer = null;
  let disposed = false;

  const state = {
    level: normalizeMoodLevel(options.initialLevel ?? DEFAULT_MOOD_LEVEL),
    playing: false,
    userPaused: Boolean(options.userPaused),
    suspended: false,
    resumeAfterSuspend: false,
    autoplayBlocked: false,
    volume: clampVolume(options.volume ?? 0.32),
    muted: Boolean(options.muted),
    supported: Boolean(AudioCtor),
    error: '',
  };

  const listeners = new Set();

  function effectiveVolume() {
    return state.muted ? 0 : state.volume;
  }

  function snapshot() {
    const track = getMoodTrack(state.level);
    return {
      level: track.level,
      track,
      playing: state.playing,
      userPaused: state.userPaused,
      suspended: state.suspended,
      autoplayBlocked: state.autoplayBlocked,
      volume: state.volume,
      muted: state.muted,
      supported: state.supported,
      error: state.error,
    };
  }

  function emit() {
    if (disposed) return;
    const snap = snapshot();
    for (const listener of listeners) {
      try {
        listener(snap);
      } catch {
        // Ignore subscriber errors.
      }
    }
  }

  function clearFade() {
    if (fadeTimer !== null) {
      clearInterval(fadeTimer);
      fadeTimer = null;
    }
  }

  function stopDeck(deck) {
    if (!deck) return;
    try {
      deck.pause();
      deck.volume = 0;
    } catch {
      // Ignore teardown errors.
    }
  }

  function safePlay(deck) {
    if (!deck) return Promise.resolve({ ok: false, blocked: false });
    try {
      const result = deck.play();
      if (result && typeof result.then === 'function') {
        return result.then(
          () => ({ ok: true, blocked: false }),
          (error) => ({ ok: false, blocked: isAutoplayError(error), error }),
        );
      }
      return Promise.resolve({ ok: true, blocked: false });
    } catch (error) {
      return Promise.resolve({ ok: false, blocked: isAutoplayError(error), error });
    }
  }

  function rampVolumes(fadeOutDeck, fadeInDeck, targetVolume, durationMs, onDone) {
    clearFade();
    if (durationMs <= 0) {
      if (fadeOutDeck) fadeOutDeck.volume = 0;
      if (fadeInDeck) fadeInDeck.volume = targetVolume;
      onDone?.();
      return;
    }

    const startOut = fadeOutDeck ? fadeOutDeck.volume : 0;
    const startIn = fadeInDeck ? fadeInDeck.volume : 0;
    const steps = Math.max(1, Math.ceil(durationMs / RAMP_STEP_MS));
    let currentStep = 0;

    fadeTimer = setInterval(() => {
      if (disposed) {
        clearFade();
        return;
      }
      currentStep += 1;
      const ratio = Math.min(1, currentStep / steps);
      if (fadeOutDeck) fadeOutDeck.volume = Math.max(0, startOut * (1 - ratio));
      if (fadeInDeck) fadeInDeck.volume = Math.min(1, startIn + (targetVolume - startIn) * ratio);
      if (ratio >= 1) {
        clearFade();
        onDone?.();
      }
    }, RAMP_STEP_MS);
  }

  async function startDeck(deck, level, fadeMs = pauseFadeMs) {
    if (!deck || disposed) return false;
    const track = getMoodTrack(level);
    const targetSrc = track.src;
    if (!deck.src || !deck.src.endsWith(targetSrc)) {
      deck.src = targetSrc;
      try {
        deck.currentTime = 0;
      } catch {
        // Ignore seek errors before metadata loads.
      }
    }
    deck.volume = 0;
    const outcome = await safePlay(deck);
    if (disposed) return false;
    if (!outcome.ok) {
      if (outcome.blocked) {
        state.autoplayBlocked = true;
        state.playing = false;
        state.error = '';
      } else {
        state.playing = false;
        state.error = 'Could not play background music.';
      }
      emit();
      return false;
    }
    state.autoplayBlocked = false;
    state.error = '';
    state.playing = true;
    rampVolumes(null, deck, effectiveVolume(), fadeMs);
    emit();
    return true;
  }

  async function play({ fromUser = false } = {}) {
    if (disposed) return snapshot();
    if (fromUser) state.userPaused = false;
    if (state.suspended) {
      state.resumeAfterSuspend = true;
      emit();
      return snapshot();
    }
    if (!state.supported) return snapshot();
    const activeDeck = decks[activeIndex];
    if (state.playing) {
      rampVolumes(null, activeDeck, effectiveVolume(), pauseFadeMs);
      emit();
      return snapshot();
    }
    await startDeck(activeDeck, state.level, pauseFadeMs);
    return snapshot();
  }

  function pause({ fromUser = false } = {}) {
    if (disposed) return snapshot();
    if (fromUser) {
      state.userPaused = true;
      state.resumeAfterSuspend = false;
      state.autoplayBlocked = false;
    }
    const activeDeck = decks[activeIndex];
    const otherDeck = decks[1 - activeIndex];
    if (!state.playing) {
      clearFade();
      stopDeck(activeDeck);
      stopDeck(otherDeck);
      emit();
      return snapshot();
    }
    state.playing = false;
    emit();
    rampVolumes(activeDeck, null, 0, pauseFadeMs, () => {
      if (!state.playing) {
        stopDeck(activeDeck);
        stopDeck(otherDeck);
      }
    });
    return snapshot();
  }

  async function toggle() {
    if (state.playing) return pause({ fromUser: true });
    return play({ fromUser: true });
  }

  async function setTrack(nextLevel, { autoPlay = false } = {}) {
    if (disposed) return snapshot();
    const level = normalizeMoodLevel(nextLevel);
    const sameLevel = level === state.level;
    state.level = level;

    const currentDeck = decks[activeIndex];
    const nextDeck = decks[1 - activeIndex];

    if (!state.supported) {
      emit();
      return snapshot();
    }

    if (state.suspended) {
      if (autoPlay && !state.userPaused) state.resumeAfterSuspend = true;
      emit();
      return snapshot();
    }

    if (sameLevel && state.playing) {
      emit();
      return snapshot();
    }

    if (!state.playing) {
      if (autoPlay && !state.userPaused) {
        await startDeck(currentDeck, level, pauseFadeMs);
      } else {
        emit();
      }
      return snapshot();
    }

    // Crossfade smoothly between dual decks.
    const nextTrack = getMoodTrack(level);
    nextDeck.src = nextTrack.src;
    try {
      nextDeck.currentTime = 0;
    } catch {
      // Ignore seek error before load.
    }
    nextDeck.volume = 0;

    const outcome = await safePlay(nextDeck);
    if (disposed) return snapshot();
    if (!outcome.ok) {
      if (outcome.blocked) {
        state.autoplayBlocked = true;
        state.playing = false;
      } else {
        state.error = 'Could not switch background music.';
      }
      emit();
      return snapshot();
    }

    const prevDeck = currentDeck;
    activeIndex = 1 - activeIndex;
    state.autoplayBlocked = false;
    state.error = '';
    state.playing = true;
    emit();

    rampVolumes(prevDeck, nextDeck, effectiveVolume(), crossfadeMs, () => {
      stopDeck(prevDeck);
    });
    return snapshot();
  }

  function setVolume(volume) {
    if (disposed) return snapshot();
    state.volume = clampVolume(volume);
    if (state.playing && decks[activeIndex]) {
      clearFade();
      decks[activeIndex].volume = effectiveVolume();
    }
    emit();
    return snapshot();
  }

  function setMuted(muted) {
    if (disposed) return snapshot();
    state.muted = Boolean(muted);
    if (state.playing && decks[activeIndex]) {
      clearFade();
      decks[activeIndex].volume = effectiveVolume();
    }
    emit();
    return snapshot();
  }

  function setSuspended(suspended) {
    if (disposed) return snapshot();
    const next = Boolean(suspended);
    if (next === state.suspended) return snapshot();
    state.suspended = next;

    if (next) {
      state.resumeAfterSuspend = state.playing || (!state.userPaused && state.autoplayBlocked);
      if (state.playing) {
        pause({ fromUser: false });
      } else {
        emit();
      }
    } else if (state.resumeAfterSuspend && !state.userPaused) {
      state.resumeAfterSuspend = false;
      void play({ fromUser: false });
    } else {
      emit();
    }
    return snapshot();
  }

  function unlock() {
    if (disposed || state.userPaused || state.suspended || state.playing) return Promise.resolve(snapshot());
    if (!state.autoplayBlocked) return Promise.resolve(snapshot());
    return play({ fromUser: false });
  }

  function reset() {
    clearFade();
    state.level = DEFAULT_MOOD_LEVEL;
    state.playing = false;
    state.userPaused = false;
    state.suspended = false;
    state.resumeAfterSuspend = false;
    state.autoplayBlocked = false;
    state.error = '';
    stopDeck(decks[0]);
    stopDeck(decks[1]);
    emit();
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    state.playing = false;
    clearFade();
    listeners.clear();
    stopDeck(decks[0]);
    stopDeck(decks[1]);
  }

  return {
    play,
    pause,
    toggle,
    setTrack,
    setVolume,
    setMuted,
    setSuspended,
    unlock,
    reset,
    getState: snapshot,
    subscribe,
    dispose,
  };
}
