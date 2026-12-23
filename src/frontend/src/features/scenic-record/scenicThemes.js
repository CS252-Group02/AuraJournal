export const DEFAULT_SCENIC_THEME_ID = 'fishing';

export const SCENIC_THEMES = Object.freeze([
  Object.freeze({
    id: 'fishing',
    name: 'Lakeside Fishing Pier',
    shortLabel: 'Fishing Pier',
    musicLabel: 'Sunset Vibes',
    musicSrc: '/scenic/23843807-sunset-vibes-lo-fichillhop-9503.mp3',
    prompt: 'Want to sit on the wooden pier and fish with me while you record?',
    description: 'Golden-hour lakeside wooden pier with gentle water ripples and Lumi fishing beside you.',
  }),
  Object.freeze({
    id: 'rainy-forest',
    name: 'Rainy Forest Porch',
    shortLabel: 'Rainy Forest',
    musicLabel: 'Lofi Study Rainy Night',
    musicSrc: '/scenic/alex-morgan-lofi-study-rainy-night-568166.mp3',
    prompt: 'How about recording on a quiet rainy forest porch with warm tea?',
    description: 'Misty emerald cedar forest seen from a sheltered wooden porch with Lumi sipping warm tea.',
  }),
  Object.freeze({
    id: 'campfire',
    name: 'Starry Meadow Campfire',
    shortLabel: 'Starry Campfire',
    musicLabel: 'Forest Trail',
    musicSrc: '/scenic/aloneintheuniverse-forest-trail-253690.mp3',
    prompt: 'Want to sit under the stars by a warm campfire while you talk?',
    description: 'Starlit pine meadow beside a glowing campfire with Lumi resting on a mossy log.',
  }),
]);

const THEME_BY_ID = new Map(SCENIC_THEMES.map((theme) => [theme.id, theme]));

export function getScenicTheme(id) {
  if (typeof id === 'string') {
    const normalized = id.trim().toLowerCase();
    const match = THEME_BY_ID.get(normalized);
    if (match) return match;
  }
  return THEME_BY_ID.get(DEFAULT_SCENIC_THEME_ID);
}

export function suggestScenicTheme(index = 0) {
  const count = SCENIC_THEMES.length;
  const numeric = Number.isFinite(Number(index)) ? Math.trunc(Number(index)) : 0;
  const safeIndex = ((numeric % count) + count) % count;
  return SCENIC_THEMES[safeIndex];
}
