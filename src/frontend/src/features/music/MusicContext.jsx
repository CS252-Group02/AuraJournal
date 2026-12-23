import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getAuthEpoch, subscribeAuthChanges } from '../../lib/api.js';
import { useLocalDay } from '../../lib/useLocalDay.js';
import { useLumi } from '../../components/lumi/lumiContext.js';
import { DEFAULT_MOOD_LEVEL, LUMI_MOOD_DURATION_MS, getMoodTrack, normalizeMoodLevel } from './musicCatalog.js';
import { analyzeLocalMood, resolveStableMoodLevel } from './localMoodAnalyzer.js';
import { fetchTodayMood } from './musicApi.js';
import { createMusicPlayer } from './musicPlayer.js';
import { readMusicPreferences, writeMusicPreferences } from './musicPreferences.js';

const TYPING_DEBOUNCE_MS = 1200;
const TYPING_SWITCH_COOLDOWN_MS = 6000;

export const MusicContext = createContext(null);

export function useMusic() {
  return useContext(MusicContext);
}

export function MusicProvider({ userId, isRecording = false, children }) {
  const { todayKey } = useLocalDay();
  const lumi = useLumi();
  const lumiRef = useRef(lumi);
  lumiRef.current = lumi;

  const [prefs, setPrefs] = useState(() => readMusicPreferences());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const playerRef = useRef(null);
  const [playerState, setPlayerState] = useState(() => ({
    level: DEFAULT_MOOD_LEVEL,
    track: getMoodTrack(DEFAULT_MOOD_LEVEL),
    playing: false,
    userPaused: false,
    suspended: false,
    autoplayBlocked: false,
    volume: prefs.volume,
    muted: prefs.muted,
    supported: typeof globalThis.Audio === 'function',
    error: '',
  }));
  const [todayMood, setTodayMood] = useState(null); // { date, level }
  const [entryMood, setEntryMood] = useState(null); // { entryId, level } | null
  const [typingMood, setTypingMood] = useState(null); // level | null
  const [manualLevel, setManualLevelState] = useState(null); // level | null
  const [voicePlaybackActive, setVoicePlaybackActive] = useState(false);

  const typingTimerRef = useRef(null);
  const lastTypingSwitchRef = useRef(0);
  const typingLevelRef = useRef(null);
  const viewingEntryIdRef = useRef(null);
  const todayKeyRef = useRef(todayKey);
  todayKeyRef.current = todayKey;

  // Resolve target mood level with strict precedence:
  // manual override -> autoMood (typing -> viewing entry -> today's latest -> default calm 3)
  const targetLevel = useMemo(() => {
    if (manualLevel !== null) return manualLevel;
    if (!prefs.autoMood) return DEFAULT_MOOD_LEVEL;
    if (typingMood !== null) return typingMood;
    if (entryMood !== null) return entryMood.level;
    if (todayMood && todayMood.date === todayKey) return todayMood.level;
    return DEFAULT_MOOD_LEVEL;
  }, [manualLevel, prefs.autoMood, typingMood, entryMood, todayMood, todayKey]);

  const targetLevelRef = useRef(targetLevel);
  targetLevelRef.current = targetLevel;
  const suspendedRef = useRef(Boolean(isRecording || voicePlaybackActive));
  suspendedRef.current = Boolean(isRecording || voicePlaybackActive);

  // Create and dispose the music player inside useEffect so React.StrictMode
  // mount -> cleanup -> remount always has a live, non-disposed player instance.
  useEffect(() => {
    const player = createMusicPlayer({
      initialLevel: targetLevelRef.current,
      volume: prefsRef.current.volume,
      muted: prefsRef.current.muted,
    });
    playerRef.current = player;
    setPlayerState(player.getState());
    const unsubscribe = player.subscribe(setPlayerState);

    if (suspendedRef.current) {
      player.setSuspended(true);
    } else {
      void player.play({ fromUser: false });
    }

    return () => {
      unsubscribe();
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      player.dispose();
      if (playerRef.current === player) playerRef.current = null;
    };
  }, []);

  // Stop & reset completely on auth changes / account switch / logout.
  useEffect(() => {
    const resetAll = () => {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      typingLevelRef.current = null;
      lastTypingSwitchRef.current = 0;
      viewingEntryIdRef.current = null;
      setTodayMood(null);
      setEntryMood(null);
      setTypingMood(null);
      setManualLevelState(null);
      setVoicePlaybackActive(false);
      playerRef.current?.reset();
      lumiRef.current?.clearMood?.();
    };
    return subscribeAuthChanges(resetAll);
  }, []);

  // Expire yesterday's remembered mood immediately when the local date rolls over,
  // and fetch the latest mood for todayKey from PostgreSQL.
  useEffect(() => {
    setTodayMood((prev) => (prev && prev.date === todayKey ? prev : null));
    if (!userId) return undefined;
    const controller = new AbortController();
    const epoch = getAuthEpoch();

    fetchTodayMood(todayKey, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted || epoch !== getAuthEpoch()) return;
        if (result && Number.isInteger(result.mood_level) && result.mood_level >= 1 && result.mood_level <= 5) {
          setTodayMood({ date: todayKey, level: result.mood_level });
        } else {
          setTodayMood(null);
        }
      })
      .catch(() => {
        // Leave existing neutral mood untouched if offline or unavailable.
      });

    return () => controller.abort();
  }, [userId, todayKey]);

  // Listen for voice recording audio playback events to auto-suspend background music.
  useEffect(() => {
    function handlePlayback(event) {
      setVoicePlaybackActive(Boolean(event?.detail?.playing));
    }
    window.addEventListener('aurajournal:voice-playback', handlePlayback);
    return () => window.removeEventListener('aurajournal:voice-playback', handlePlayback);
  }, []);

  useEffect(() => {
    playerRef.current?.setSuspended(Boolean(isRecording || voicePlaybackActive));
  }, [isRecording, voicePlaybackActive]);

  // Unlock autoplay on the first user gesture if playback was blocked and user has not paused.
  // Ignore clicks targeting the music toggle button itself so pointerdown doesn't unlock right
  // before the button's click handler toggles it straight back to paused.
  useEffect(() => {
    if (!playerState.autoplayBlocked || playerState.userPaused) return undefined;
    let unlocked = false;
    const cleanup = () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
    const handlePointerDown = (event) => {
      if (unlocked || event.target?.closest?.('[data-music-toggle="true"]')) return;
      unlocked = true;
      cleanup();
      void playerRef.current?.unlock();
    };
    const handleKeyDown = () => {
      if (unlocked) return;
      unlocked = true;
      cleanup();
      void playerRef.current?.unlock();
    };
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('keydown', handleKeyDown, { passive: true });
    return cleanup;
  }, [playerState.autoplayBlocked, playerState.userPaused]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    void player.setTrack(targetLevel, { autoPlay: !player.getState().userPaused });
  }, [targetLevel]);

  const setTypingMoodFromText = useCallback((text) => {
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      typingTimerRef.current = null;
      const result = analyzeLocalMood(text, { minWords: 3 });
      if (result.wordCount < 3 || result.confidence <= 0) return;

      const prev = typingLevelRef.current ?? DEFAULT_MOOD_LEVEL;
      const next = resolveStableMoodLevel(prev, result.score, { hysteresis: 0.25 });
      if (next === typingLevelRef.current) return;

      const now = Date.now();
      if (typingLevelRef.current !== null && now - lastTypingSwitchRef.current < TYPING_SWITCH_COOLDOWN_MS) {
        return;
      }
      typingLevelRef.current = next;
      lastTypingSwitchRef.current = now;
      setTypingMood(next);
    }, TYPING_DEBOUNCE_MS);
  }, []);

  const clearTypingMood = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    typingLevelRef.current = null;
    setTypingMood(null);
  }, []);

  const setViewingEntryMood = useCallback((entryId, level) => {
    if (!entryId) return;
    viewingEntryIdRef.current = entryId;
    if (Number.isInteger(level) && level >= 1 && level <= 5) {
      setEntryMood({ entryId, level });
    }
  }, []);

  const clearViewingEntryMood = useCallback(() => {
    viewingEntryIdRef.current = null;
    setEntryMood(null);
  }, []);

  const commitSavedEntryMood = useCallback((entry, level) => {
    const normalized = normalizeMoodLevel(level);
    setManualLevelState(null);
    clearTypingMood();
    if (entry?.journal_date === todayKeyRef.current) {
      setTodayMood({ date: todayKeyRef.current, level: normalized });
    }
    if (entry?.id && viewingEntryIdRef.current === entry.id) {
      setEntryMood({ entryId: entry.id, level: normalized });
    }
    lumiRef.current?.triggerMood?.(normalized, LUMI_MOOD_DURATION_MS);
  }, [clearTypingMood]);

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.getState().playing) {
      player.pause({ fromUser: true });
    } else {
      void player.play({ fromUser: true });
    }
  }, []);

  const setVolume = useCallback((volume) => {
    const next = writeMusicPreferences({ volume });
    prefsRef.current = next;
    setPrefs(next);
    playerRef.current?.setVolume(next.volume);
  }, []);

  const setMuted = useCallback((muted) => {
    const next = writeMusicPreferences({ muted: Boolean(muted) });
    prefsRef.current = next;
    setPrefs(next);
    playerRef.current?.setMuted(next.muted);
  }, []);

  const setAutoMood = useCallback((autoMood) => {
    const enabled = Boolean(autoMood);
    const next = writeMusicPreferences({ autoMood: enabled });
    prefsRef.current = next;
    setPrefs(next);
    if (enabled) setManualLevelState(null);
  }, []);

  const setManualLevel = useCallback((level) => {
    if (level === null) {
      setManualLevelState(null);
      return;
    }
    const normalized = normalizeMoodLevel(level);
    setManualLevelState(normalized);
  }, []);

  const value = useMemo(() => ({
    state: playerState,
    preferences: prefs,
    targetLevel,
    manualLevel,
    setTypingMood: setTypingMoodFromText,
    clearTypingMood,
    setViewingEntryMood,
    clearViewingEntryMood,
    commitSavedEntryMood,
    togglePlay,
    setVolume,
    setMuted,
    setAutoMood,
    setManualLevel,
  }), [
    playerState,
    prefs,
    targetLevel,
    manualLevel,
    setTypingMoodFromText,
    clearTypingMood,
    setViewingEntryMood,
    clearViewingEntryMood,
    commitSavedEntryMood,
    togglePlay,
    setVolume,
    setMuted,
    setAutoMood,
    setManualLevel,
  ]);

  return (
    <MusicContext.Provider value={value}>
      {children}
    </MusicContext.Provider>
  );
}
