import { DEFAULT_SCENIC_THEME_ID, getScenicTheme } from './scenicThemes.js';

const DEFAULT_VOLUME = 0.45;
const DUCK_GAIN_RATIO = 0.18;
const DUCK_DOWN_RAMP_SEC = 0.42;
const DUCK_UP_RAMP_SEC = 0.65;
const CONTROL_RAMP_SEC = 0.18;
const FADE_IN_RAMP_SEC = 0.85;
const STOP_RAMP_SEC = 0.15;

function clampVolume(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.min(1, Math.max(0, numeric));
}

function resolveAudioContextCtor(customCtor) {
  if (typeof customCtor === 'function') return customCtor;
  if (typeof globalThis === 'undefined') return null;
  return globalThis.AudioContext || globalThis.webkitAudioContext || null;
}

function rampAudioParam(param, targetValue, durationSec, now) {
  if (!param) return;
  if (typeof param.cancelScheduledValues === 'function') {
    param.cancelScheduledValues(now);
  }
  if (typeof param.setValueAtTime === 'function') {
    const current = Number.isFinite(param.value) ? param.value : 0;
    param.setValueAtTime(current, now);
  }
  if (typeof param.linearRampToValueAtTime === 'function') {
    param.linearRampToValueAtTime(targetValue, now + Math.max(0.01, durationSec));
  } else {
    param.value = targetValue;
  }
}

function safeDisconnect(node) {
  if (!node) return;
  try {
    if (typeof node.disconnect === 'function') node.disconnect();
  } catch {
    // Ignore disconnect errors on already torn-down nodes.
  }
}

export function createScenicAudioController(options = {}) {
  const initialVolume = clampVolume(options.volume) ?? DEFAULT_VOLUME;
  const state = {
    themeId: getScenicTheme(options.themeId ?? DEFAULT_SCENIC_THEME_ID).id,
    playing: false,
    blocked: false,
    volume: initialVolume,
    muted: Boolean(options.muted),
    ducked: Boolean(options.ducked),
    disposed: false,
  };

  let audioCtx = null;
  let masterGain = null;
  let track = null;
  let source = null;
  let mediaBlocked = false;
  const listeners = new Set();
  if (typeof options.onStateChange === 'function') {
    listeners.add(options.onStateChange);
  }

  function isSupported() {
    return Boolean(resolveAudioContextCtor(options.AudioContext));
  }

  function getContextState() {
    if (audioCtx) return audioCtx.state || 'running';
    return state.disposed ? 'closed' : 'idle';
  }

  function computeEffectiveGain() {
    if (!state.playing || state.muted) return 0;
    return state.volume * (state.ducked ? DUCK_GAIN_RATIO : 1);
  }

  function getState() {
    return {
      supported: isSupported(),
      playing: state.playing,
      blocked: state.blocked || mediaBlocked,
      contextState: getContextState(),
      themeId: state.themeId,
      volume: state.volume,
      muted: state.muted,
      ducked: state.ducked,
      effectiveGain: computeEffectiveGain(),
      disposed: state.disposed,
    };
  }

  function notifyStateChange() {
    if (state.disposed) return;
    const snapshot = getState();
    for (const listener of listeners) {
      try {
        listener(snapshot);
      } catch {
        // Ignore listener errors.
      }
    }
  }

  function onStateChange(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function applyMasterGain(rampSec = CONTROL_RAMP_SEC) {
    if (!audioCtx || !masterGain) return;
    const now = audioCtx.currentTime || 0;
    const target = state.muted ? 0 : state.volume * (state.ducked ? DUCK_GAIN_RATIO : 1);
    rampAudioParam(masterGain.gain, target, rampSec, now);
  }

  function ensureContext() {
    if (audioCtx) return audioCtx;
    const Ctor = resolveAudioContextCtor(options.AudioContext);
    if (!Ctor) return null;

    const ctx = new Ctor();
    audioCtx = ctx;
    state.blocked = ctx.state === 'suspended';
    ctx.onstatechange = () => {
      if (state.disposed || audioCtx !== ctx) return;
      state.blocked = ctx.state === 'suspended';
      notifyStateChange();
    };
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);
    return ctx;
  }

  function resumeContext(ctx) {
    if (!ctx) return Promise.resolve(getState());
    state.blocked = ctx.state === 'suspended';
    if (ctx.state !== 'suspended' || typeof ctx.resume !== 'function') {
      return Promise.resolve(getState());
    }
    try {
      const resumed = ctx.resume();
      if (resumed && typeof resumed.then === 'function') {
        return resumed.then(
          () => {
            if (!state.disposed && audioCtx === ctx) {
              state.blocked = ctx.state === 'suspended';
              notifyStateChange();
            }
            return getState();
          },
          () => {
            if (!state.disposed && audioCtx === ctx) {
              state.blocked = ctx.state === 'suspended';
              notifyStateChange();
            }
            return getState();
          },
        );
      }
    } catch {
      // Ignore resume failure outside user gesture.
    }
    state.blocked = ctx.state === 'suspended';
    return Promise.resolve(getState());
  }

  function releaseTrack() {
    mediaBlocked = false;
    if (!track) return;
    track.pause();
    track.removeAttribute('src');
    track.load();
    safeDisconnect(source);
    track = null;
    source = null;
  }

  function playTrack() {
    const current = track;
    if (!current) return;
    mediaBlocked = false;
    current.play().catch(error => {
      if (current !== track) return;
      if (error.name === 'NotAllowedError') mediaBlocked = true;
      else stop();
      notifyStateChange();
    });
  }

  function mountScene(themeId) {
    releaseTrack();
    const AudioElement = options.Audio ?? globalThis.Audio;
    if (!AudioElement || !audioCtx?.createMediaElementSource) return;
    track = new AudioElement(getScenicTheme(themeId).musicSrc);
    track.loop = true;
    source = audioCtx.createMediaElementSource(track);
    source.connect(masterGain);
    playTrack();
  }

  function closeContext() {
    releaseTrack();
    const ctxToClose = audioCtx;
    const gainToDisconnect = masterGain;
    audioCtx = null;
    masterGain = null;

    if (ctxToClose) {
      try {
        ctxToClose.onstatechange = null;
      } catch {
        // Ignore read-only handler errors.
      }
    }

    if (ctxToClose && gainToDisconnect) {
      const now = ctxToClose.currentTime || 0;
      rampAudioParam(gainToDisconnect.gain, 0, STOP_RAMP_SEC, now);
    }
    safeDisconnect(gainToDisconnect);

    if (ctxToClose && typeof ctxToClose.close === 'function') {
      try {
        const result = ctxToClose.close();
        if (result && typeof result.catch === 'function') {
          result.catch(() => {});
        }
      } catch {
        // Ignore close errors if context is already closed.
      }
    }
  }

  function start(themeId) {
    if (state.disposed) return getState();

    const nextThemeId = getScenicTheme(themeId ?? state.themeId).id;
    const themeChanged = nextThemeId !== state.themeId;
    state.themeId = nextThemeId;

    const ctx = ensureContext();
    const wasPlaying = state.playing;
    state.playing = true;

    if (ctx) {
      if (!wasPlaying || themeChanged || !track) {
        mountScene(state.themeId);
      } else if (track.paused) {
        playTrack();
      }
      applyMasterGain(wasPlaying ? CONTROL_RAMP_SEC : FADE_IN_RAMP_SEC);
      void resumeContext(ctx);
    } else {
      state.blocked = false;
    }

    return getState();
  }

  function unlock() {
    if (state.disposed || !state.playing) return Promise.resolve(getState());
    const ctx = ensureContext();
    if (!ctx) {
      state.blocked = false;
      return Promise.resolve(getState());
    }
    if (!track) {
      mountScene(state.themeId);
    } else if (track.paused) {
      playTrack();
    }
    applyMasterGain(CONTROL_RAMP_SEC);
    return resumeContext(ctx);
  }

  function switchTheme(themeId) {
    if (state.disposed) return getState();
    const nextThemeId = getScenicTheme(themeId).id;
    if (nextThemeId === state.themeId && state.playing && track) {
      return getState();
    }
    state.themeId = nextThemeId;

    if (state.playing && audioCtx) {
      mountScene(state.themeId);
      applyMasterGain(CONTROL_RAMP_SEC);
    }
    return getState();
  }

  function stop() {
    state.playing = false;
    state.blocked = false;
    closeContext();
    return getState();
  }

  function setVolume(volume) {
    if (state.disposed) return getState();
    const clamped = clampVolume(volume);
    if (clamped === null) return getState();
    state.volume = clamped;
    if (state.playing) applyMasterGain(CONTROL_RAMP_SEC);
    return getState();
  }

  function setMuted(muted) {
    if (state.disposed) return getState();
    state.muted = Boolean(muted);
    if (state.playing) applyMasterGain(CONTROL_RAMP_SEC);
    return getState();
  }

  function setDucked(ducked) {
    if (state.disposed) return getState();
    const nextDucked = Boolean(ducked);
    state.ducked = nextDucked;
    if (state.playing) {
      applyMasterGain(nextDucked ? DUCK_DOWN_RAMP_SEC : DUCK_UP_RAMP_SEC);
    }
    return getState();
  }

  function dispose() {
    if (state.disposed) return getState();
    state.disposed = true;
    state.playing = false;
    state.blocked = false;
    listeners.clear();
    closeContext();
    return getState();
  }

  return {
    start,
    unlock,
    switchTheme,
    stop,
    setVolume,
    setMuted,
    setDucked,
    onStateChange,
    getState,
    dispose,
  };
}

export default createScenicAudioController;
