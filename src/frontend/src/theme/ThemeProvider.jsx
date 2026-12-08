import { createContext, useContext, useLayoutEffect, useState } from 'react';
import {
  applyTheme, DEFAULT_PALETTE, normalizePalette, normalizeTheme, PALETTE_KEYS, persistPalette, persistTheme,
  readPalettes, readTheme, THEME_KEY,
} from './theme.js';

const ThemeContext = createContext({
  theme: 'light', palette: DEFAULT_PALETTE, palettes: { light: DEFAULT_PALETTE, dark: DEFAULT_PALETTE },
  setTheme() {}, setPalette() {},
});
export function useTheme() { return useContext(ThemeContext); }

const STORAGE_KEYS = [THEME_KEY, PALETTE_KEYS.light, PALETTE_KEYS.dark];

export function ThemeProvider({ children }) {
  const [theme, updateTheme] = useState(() => typeof document === 'undefined' ? 'light'
    : normalizeTheme(document.documentElement.dataset.theme || readTheme()));
  const [palettes, updatePalettes] = useState(() => typeof window === 'undefined'
    ? { light: DEFAULT_PALETTE, dark: DEFAULT_PALETTE } : readPalettes());

  useLayoutEffect(() => {
    applyTheme(theme, palettes[theme]);
  }, [theme, palettes]);

  useLayoutEffect(() => {
    function sync(event) {
      if (event.key !== null && !STORAGE_KEYS.includes(event.key)) return;
      updateTheme(readTheme());
      updatePalettes(readPalettes());
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function setTheme(value) {
    const next = normalizeTheme(value);
    applyTheme(next, palettes[next]);
    persistTheme(next);
    updateTheme(next);
  }

  function setPalette(mode, value) {
    const slot = normalizeTheme(mode);
    const next = { ...palettes, [slot]: normalizePalette(value, slot) };
    applyTheme(slot, next[slot]);
    persistPalette(slot, next[slot]);
    persistTheme(slot);
    updatePalettes(next);
    updateTheme(slot);
  }

  return <ThemeContext.Provider value={{ theme, palette: palettes[theme], palettes, setTheme, setPalette }}>
    {children}
  </ThemeContext.Provider>;
}
