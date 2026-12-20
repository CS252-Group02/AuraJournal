export const THEME_KEY = 'aurajournal-theme';
export const DEFAULT_THEME = 'light';
export const THEMES = ['light', 'dark'];

export const PALETTE_KEYS = { light: 'aurajournal-palette-light', dark: 'aurajournal-palette-dark' };
export const DEFAULT_PALETTE = 'aura';
export const PALETTES = [
  { id: 'aura', name: 'Aura', modes: ['light', 'dark'] },
  { id: 'github', name: 'GitHub', modes: ['light', 'dark'] },
  { id: 'catppuccin', name: 'Catppuccin', modes: ['light', 'dark'] },
  { id: 'gruvbox', name: 'Gruvbox', modes: ['light', 'dark'] },
  { id: 'rose-pine', name: 'Rosé Pine', modes: ['light', 'dark'] },
  { id: 'white-blue', name: 'White Blue', modes: ['light'] },
  { id: 'nord', name: 'Nord', modes: ['dark'] },
  { id: 'tokyo-night', name: 'Tokyo Night', modes: ['dark'] },
  { id: 'dracula', name: 'Dracula', modes: ['dark'] },
  { id: 'one-dark', name: 'One Dark', modes: ['dark'] },
];

export function normalizeTheme(value) {
  return THEMES.includes(value) ? value : DEFAULT_THEME;
}

export function palettesFor(theme) {
  const mode = normalizeTheme(theme);
  return PALETTES.filter(palette => palette.modes.includes(mode));
}

export function normalizePalette(value, theme) {
  return palettesFor(theme).some(palette => palette.id === value) ? value : DEFAULT_PALETTE;
}

export function readTheme() {
  try { return normalizeTheme(window.localStorage.getItem(THEME_KEY)); }
  catch { return DEFAULT_THEME; }
}

export function readPalette(theme) {
  const mode = normalizeTheme(theme);
  try { return normalizePalette(window.localStorage.getItem(PALETTE_KEYS[mode]), mode); }
  catch { return DEFAULT_PALETTE; }
}

export function readPalettes() {
  return { light: readPalette('light'), dark: readPalette('dark') };
}

export function applyTheme(theme, palette = readPalette(theme)) {
  const mode = normalizeTheme(theme);
  document.documentElement.dataset.theme = mode;
  document.documentElement.dataset.palette = normalizePalette(palette, mode);
}

export function persistTheme(theme) {
  try { window.localStorage.setItem(THEME_KEY, normalizeTheme(theme)); }
  catch { return; }
}

export function persistPalette(theme, palette) {
  const mode = normalizeTheme(theme);
  try { window.localStorage.setItem(PALETTE_KEYS[mode], normalizePalette(palette, mode)); }
  catch { return; }
}
