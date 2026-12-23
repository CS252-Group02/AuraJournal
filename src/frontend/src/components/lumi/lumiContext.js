import { createContext, useContext, useEffect } from 'react';

export const LumiContext = createContext(null);

export function useLumi() {
  return useContext(LumiContext);
}

/**
 * Publish live journaling signals to the nearest LumiContext provider.
 * Safe no-op when rendered outside LumiContext.
 */
export function useLumiSignal(signal) {
  const ctx = useContext(LumiContext);
  const setSignal = ctx?.setSignal;
  const isRecording = signal?.isRecording;
  const isWriting = signal?.isWriting;
  const isReflecting = signal?.isReflecting;
  const streakDays = signal?.streakDays;
  const hasEntryToday = signal?.hasEntryToday;
  const hasRecapData = signal?.hasRecapData;

  useEffect(() => {
    if (typeof setSignal !== 'function') return undefined;
    const next = {};
    if (isRecording !== undefined) next.isRecording = Boolean(isRecording);
    if (isWriting !== undefined) next.isWriting = Boolean(isWriting);
    if (isReflecting !== undefined) next.isReflecting = Boolean(isReflecting);
    if (typeof streakDays === 'number') next.streakDays = streakDays;
    if (typeof hasEntryToday === 'boolean') next.hasEntryToday = hasEntryToday;
    if (typeof hasRecapData === 'boolean') next.hasRecapData = hasRecapData;
    setSignal(next);
    return () => {
      const cleared = {};
      if (isRecording !== undefined) cleared.isRecording = false;
      if (isWriting !== undefined) cleared.isWriting = false;
      if (isReflecting !== undefined) cleared.isReflecting = false;
      if (Object.keys(cleared).length > 0) setSignal(cleared);
    };
  }, [setSignal, isRecording, isWriting, isReflecting, streakDays, hasEntryToday, hasRecapData]);
}
