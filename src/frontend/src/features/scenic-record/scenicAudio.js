import { DEFAULT_SCENIC_THEME_ID, getScenicTheme } from './scenicThemes.js';

const DEFAULT_VOLUME = 0.45;
const DUCK_GAIN_RATIO = 0.18;
const DUCK_DOWN_RAMP_SEC = 0.42;
const DUCK_UP_RAMP_SEC = 0.65;
const CONTROL_RAMP_SEC = 0.18;
const FADE_IN_RAMP_SEC = 0.85;
const STOP_RAMP_SEC = 0.15;

// Warm pentatonic frequencies (Hz)
const KALIMBA_NOTES = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
const RHODES_CHORDS = [
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [164.81, 196.0, 246.94, 293.66], // Em7
  [146.83, 174.61, 220.0, 261.63], // Dm7
  [130.81, 164.81, 196.0, 246.94], // Cmaj7
];
const CHIME_NOTES = [440.0, 493.88, 554.37, 659.25, 739.99, 880.0, 987.77];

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

function createPinkNoiseBuffer(ctx, durationSec = 4) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  // Paul Kellet's pink noise filter for warm organic texture.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
    b6 = white * 0.115926;
  }

  // Smooth loop boundary crossfade to avoid clicks when looping.
  const fadeSamples = Math.min(2048, Math.floor(length * 0.05));
  for (let i = 0; i < fadeSamples; i += 1) {
    const ratio = i / fadeSamples;
    data[i] *= ratio;
    data[length - 1 - i] *= ratio;
  }

  return buffer;
}

function createWhiteNoiseBuffer(ctx, durationSec = 0.12) {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(256, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * Math.exp((-i / length) * 6);
  }
  return buffer;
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

function safeStopNode(node) {
  if (!node) return;
  try {
    if (typeof node.stop === 'function') node.stop();
  } catch {
    // Node may already be stopped.
  }
  try {
    if (typeof node.disconnect === 'function') node.disconnect();
  } catch {
    // Node may already be disconnected.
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

function createSceneRig(ctx, destination) {
  const timers = new Set();
  const intervals = new Set();
  const stoppableNodes = new Set();
  const allNodes = new Set();
  let tornDown = false;

  const sceneGain = ctx.createGain();
  sceneGain.gain.value = 0.0001;
  sceneGain.connect(destination);
  allNodes.add(sceneGain);

  const now = ctx.currentTime || 0;
  rampAudioParam(sceneGain.gain, 1, FADE_IN_RAMP_SEC, now);

  function trackNode(node, stoppable = false) {
    if (!node) return node;
    allNodes.add(node);
    if (stoppable) stoppableNodes.add(node);
    return node;
  }

  function scheduleTimeout(fn, delayMs) {
    if (tornDown) return null;
    const id = setTimeout(() => {
      timers.delete(id);
      if (!tornDown) fn();
    }, delayMs);
    timers.add(id);
    return id;
  }

  function scheduleInterval(fn, intervalMs) {
    if (tornDown) return null;
    const id = setInterval(() => {
      if (!tornDown) fn();
    }, intervalMs);
    intervals.add(id);
    return id;
  }

  function addLoopingNoise(buffer, filterType, frequency, q, gainValue) {
    const source = trackNode(ctx.createBufferSource(), true);
    source.buffer = buffer;
    source.loop = true;

    const filter = trackNode(ctx.createBiquadFilter());
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;

    const gain = trackNode(ctx.createGain());
    gain.gain.value = gainValue;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(sceneGain);
    source.start();

    return { source, filter, gain };
  }

  function addLfo(rateHz, depth, targetParam) {
    const osc = trackNode(ctx.createOscillator(), true);
    osc.type = 'sine';
    osc.frequency.value = rateHz;

    const depthGain = trackNode(ctx.createGain());
    depthGain.gain.value = depth;

    osc.connect(depthGain);
    depthGain.connect(targetParam);
    osc.start();
    return { osc, depthGain };
  }

  function releaseNode(node) {
    if (!node) return;
    stoppableNodes.delete(node);
    allNodes.delete(node);
    safeDisconnect(node);
  }

  function scheduleCleanup(nodes, delayMs) {
    scheduleTimeout(() => {
      for (const node of nodes) releaseNode(node);
    }, delayMs);
  }

  function teardown() {
    if (tornDown) return;
    tornDown = true;

    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const id of intervals) clearInterval(id);
    intervals.clear();

    for (const node of stoppableNodes) safeStopNode(node);
    stoppableNodes.clear();
    for (const node of allNodes) safeDisconnect(node);
    allNodes.clear();
  }

  return {
    sceneGain,
    isTornDown: () => tornDown,
    trackNode,
    scheduleTimeout,
    scheduleInterval,
    scheduleCleanup,
    addLoopingNoise,
    addLfo,
    teardown,
  };
}

function buildFishingScene(ctx, destination) {
  const rig = createSceneRig(ctx, destination);
  const pinkNoise = createPinkNoiseBuffer(ctx, 4.5);

  // Soft low-pass filtered lake water lapping with slow wave LFO.
  const lake = rig.addLoopingNoise(pinkNoise, 'lowpass', 320, 0.75, 0.34);
  rig.addLfo(0.11, 130, lake.filter.frequency);
  rig.addLfo(0.08, 0.08, lake.gain.gain);

  // Delicate lakeside air shimmer.
  const breeze = rig.addLoopingNoise(pinkNoise, 'bandpass', 920, 0.9, 0.035);
  rig.addLfo(0.06, 0.015, breeze.gain.gain);

  let lastNoteIdx = 2;

  function playKalimbaPluck() {
    if (rig.isTornDown()) return;
    const now = ctx.currentTime || 0;
    const step = Math.floor(Math.random() * 5) - 2;
    lastNoteIdx = Math.max(0, Math.min(KALIMBA_NOTES.length - 1, lastNoteIdx + step));
    const freq = KALIMBA_NOTES[lastNoteIdx];

    const fundamental = rig.trackNode(ctx.createOscillator(), true);
    fundamental.type = 'sine';
    fundamental.frequency.value = freq;

    const overtone = rig.trackNode(ctx.createOscillator(), true);
    overtone.type = 'triangle';
    overtone.frequency.value = freq * 2;

    const overtoneGain = rig.trackNode(ctx.createGain());
    overtoneGain.gain.value = 0.14;

    const toneFilter = rig.trackNode(ctx.createBiquadFilter());
    toneFilter.type = 'lowpass';
    toneFilter.frequency.value = 2100;

    const env = rig.trackNode(ctx.createGain());
    env.gain.value = 0.0001;
    if (typeof env.gain.setValueAtTime === 'function') {
      env.gain.setValueAtTime(0.0001, now);
    }
    if (typeof env.gain.linearRampToValueAtTime === 'function') {
      env.gain.linearRampToValueAtTime(0.14, now + 0.014);
      env.gain.linearRampToValueAtTime(0.0001, now + 1.85);
    }

    fundamental.connect(toneFilter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(toneFilter);
    toneFilter.connect(env);
    env.connect(rig.sceneGain);

    fundamental.start(now);
    overtone.start(now);
    fundamental.stop(now + 1.9);
    overtone.stop(now + 1.9);
    rig.scheduleCleanup([fundamental, overtone, overtoneGain, toneFilter, env], 2050);

    const nextDelay = 1900 + Math.random() * 2100;
    rig.scheduleTimeout(playKalimbaPluck, nextDelay);
  }

  rig.scheduleTimeout(playKalimbaPluck, 650);
  return rig.teardown;
}

function buildRainyForestScene(ctx, destination) {
  const rig = createSceneRig(ctx, destination);
  const pinkNoise = createPinkNoiseBuffer(ctx, 4.0);

  // Soft bandpass pink-noise rain patter on porch roof & cedar canopy.
  const rainMid = rig.addLoopingNoise(pinkNoise, 'bandpass', 1250, 0.55, 0.28);
  rig.addLfo(0.07, 160, rainMid.filter.frequency);

  const rainFine = rig.addLoopingNoise(pinkNoise, 'bandpass', 2700, 0.7, 0.075);
  rig.addLfo(0.05, 0.02, rainFine.gain.gain);

  // Subtle sheltered forest rumble underneath the rain.
  rig.addLoopingNoise(pinkNoise, 'lowpass', 240, 0.6, 0.14);

  let chordIdx = 0;

  function playRhodesChord() {
    if (rig.isTornDown()) return;
    const now = ctx.currentTime || 0;
    const notes = RHODES_CHORDS[chordIdx % RHODES_CHORDS.length];
    chordIdx += 1;

    const chordFilter = rig.trackNode(ctx.createBiquadFilter());
    chordFilter.type = 'lowpass';
    chordFilter.frequency.value = 760;
    chordFilter.Q.value = 0.7;

    const chordEnv = rig.trackNode(ctx.createGain());
    chordEnv.gain.value = 0.0001;
    if (typeof chordEnv.gain.setValueAtTime === 'function') {
      chordEnv.gain.setValueAtTime(0.0001, now);
    }
    if (typeof chordEnv.gain.linearRampToValueAtTime === 'function') {
      chordEnv.gain.linearRampToValueAtTime(0.11, now + 1.15);
      chordEnv.gain.linearRampToValueAtTime(0.075, now + 4.4);
      chordEnv.gain.linearRampToValueAtTime(0.0001, now + 6.0);
    }

    // Soft Rhodes tremolo warmth.
    const tremolo = rig.trackNode(ctx.createOscillator(), true);
    tremolo.type = 'sine';
    tremolo.frequency.value = 2.6;
    const tremDepth = rig.trackNode(ctx.createGain());
    tremDepth.gain.value = 0.012;
    tremolo.connect(tremDepth);
    tremDepth.connect(chordEnv.gain);

    chordFilter.connect(chordEnv);
    chordEnv.connect(rig.sceneGain);

    const chordNodes = [chordFilter, chordEnv, tremolo, tremDepth];
    for (const freq of notes) {
      const voice = rig.trackNode(ctx.createOscillator(), true);
      voice.type = 'sine';
      voice.frequency.value = freq;

      const tine = rig.trackNode(ctx.createOscillator(), true);
      tine.type = 'triangle';
      tine.frequency.value = freq * 2;
      const tineGain = rig.trackNode(ctx.createGain());
      tineGain.gain.value = 0.08;

      voice.connect(chordFilter);
      tine.connect(tineGain);
      tineGain.connect(chordFilter);

      voice.start(now);
      tine.start(now);
      voice.stop(now + 6.1);
      tine.stop(now + 6.1);
      chordNodes.push(voice, tine, tineGain);
    }

    tremolo.start(now);
    tremolo.stop(now + 6.1);
    rig.scheduleCleanup(chordNodes, 6300);
  }

  rig.scheduleTimeout(playRhodesChord, 400);
  rig.scheduleInterval(playRhodesChord, 5800);
  return rig.teardown;
}

function buildCampfireScene(ctx, destination) {
  const rig = createSceneRig(ctx, destination);
  const pinkNoise = createPinkNoiseBuffer(ctx, 4.0);
  const popBuffer = createWhiteNoiseBuffer(ctx, 0.08);

  // Cozy low hearth warmth.
  const hearth = rig.addLoopingNoise(pinkNoise, 'lowpass', 175, 0.7, 0.24);
  rig.addLfo(0.42, 0.05, hearth.gain.gain);

  // Soft warm night pad (open A fifth/ninth).
  const padFilter = rig.trackNode(ctx.createBiquadFilter());
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 460;
  const padGain = rig.trackNode(ctx.createGain());
  padGain.gain.value = 0.045;
  padFilter.connect(padGain);
  padGain.connect(rig.sceneGain);

  for (const freq of [110.0, 164.81, 246.94]) {
    const osc = rig.trackNode(ctx.createOscillator(), true);
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(padFilter);
    osc.start();
  }

  // Organic fire crackle pops.
  function triggerCrackle() {
    if (rig.isTornDown()) return;
    const now = ctx.currentTime || 0;
    const burst = rig.trackNode(ctx.createBufferSource(), true);
    burst.buffer = popBuffer;

    const filter = rig.trackNode(ctx.createBiquadFilter());
    filter.type = 'bandpass';
    filter.frequency.value = 1800 + Math.random() * 2600;
    filter.Q.value = 2.4;

    const gain = rig.trackNode(ctx.createGain());
    const peak = 0.035 + Math.random() * 0.055;
    gain.gain.value = 0.0001;
    if (typeof gain.gain.setValueAtTime === 'function') {
      gain.gain.setValueAtTime(0.0001, now);
    }
    if (typeof gain.gain.linearRampToValueAtTime === 'function') {
      gain.gain.linearRampToValueAtTime(peak, now + 0.004);
      gain.gain.linearRampToValueAtTime(0.0001, now + 0.045);
    }

    burst.connect(filter);
    filter.connect(gain);
    gain.connect(rig.sceneGain);
    burst.start(now);
    burst.stop(now + 0.06);
    rig.scheduleCleanup([burst, filter, gain], 160);

    const nextCrackleMs = 190 + Math.random() * 720;
    rig.scheduleTimeout(triggerCrackle, nextCrackleMs);
  }

  // Gentle nocturnal music-box chime notes.
  function playChimeNote() {
    if (rig.isTornDown()) return;
    const now = ctx.currentTime || 0;
    const freq = CHIME_NOTES[Math.floor(Math.random() * CHIME_NOTES.length)];

    const bell = rig.trackNode(ctx.createOscillator(), true);
    bell.type = 'sine';
    bell.frequency.value = freq;

    const shimmer = rig.trackNode(ctx.createOscillator(), true);
    shimmer.type = 'sine';
    shimmer.frequency.value = freq * 2;
    const shimmerGain = rig.trackNode(ctx.createGain());
    shimmerGain.gain.value = 0.12;

    const env = rig.trackNode(ctx.createGain());
    env.gain.value = 0.0001;
    if (typeof env.gain.setValueAtTime === 'function') {
      env.gain.setValueAtTime(0.0001, now);
    }
    if (typeof env.gain.linearRampToValueAtTime === 'function') {
      env.gain.linearRampToValueAtTime(0.085, now + 0.01);
      env.gain.linearRampToValueAtTime(0.0001, now + 2.35);
    }

    bell.connect(env);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(env);
    env.connect(rig.sceneGain);

    bell.start(now);
    shimmer.start(now);
    bell.stop(now + 2.4);
    shimmer.stop(now + 2.4);
    rig.scheduleCleanup([bell, shimmer, shimmerGain, env], 2550);

    const nextChimeMs = 2600 + Math.random() * 2400;
    rig.scheduleTimeout(playChimeNote, nextChimeMs);
  }

  rig.scheduleTimeout(triggerCrackle, 250);
  rig.scheduleTimeout(playChimeNote, 900);
  return rig.teardown;
}

const SCENE_BUILDERS = {
  fishing: buildFishingScene,
  'rainy-forest': buildRainyForestScene,
  campfire: buildCampfireScene,
};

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
  let teardownScene = null;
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
      blocked: state.blocked,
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

  function mountScene(themeId) {
    if (teardownScene) {
      teardownScene();
      teardownScene = null;
    }
    if (!audioCtx || !masterGain) return;
    const builder = SCENE_BUILDERS[themeId] || SCENE_BUILDERS[DEFAULT_SCENIC_THEME_ID];
    teardownScene = builder(audioCtx, masterGain);
  }

  function closeContext() {
    if (teardownScene) {
      teardownScene();
      teardownScene = null;
    }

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
      if (!wasPlaying || themeChanged || !teardownScene) {
        mountScene(state.themeId);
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
    if (!teardownScene) {
      mountScene(state.themeId);
    }
    applyMasterGain(CONTROL_RAMP_SEC);
    return resumeContext(ctx);
  }

  function switchTheme(themeId) {
    if (state.disposed) return getState();
    const nextThemeId = getScenicTheme(themeId).id;
    if (nextThemeId === state.themeId && state.playing && teardownScene) {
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
