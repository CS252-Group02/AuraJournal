import { useTheme } from './ThemeProvider.jsx';
import { palettesFor } from './theme.js';

export default function ThemePicker({ mode, labelledBy }) {
  const { palettes, setPalette } = useTheme();
  return <div className="theme-picker" role="group" aria-labelledby={labelledBy}>
    {palettesFor(mode).map(palette => <button key={palette.id} type="button" className="theme-card"
      aria-pressed={palettes[mode] === palette.id} onClick={() => setPalette(mode, palette.id)}>
      <span className="theme-preview" data-theme={mode} data-palette={palette.id} aria-hidden="true">
        <span className="theme-preview-card">
          <span className="theme-preview-title" />
          <span className="theme-preview-line" />
          <span className="theme-preview-line is-short" />
          <span className="theme-preview-button" />
        </span>
        <span className="theme-preview-tones"><span /><span /><span /></span>
      </span>
      <span className="theme-card-name">{palette.name}</span>
    </button>)}
  </div>;
}
