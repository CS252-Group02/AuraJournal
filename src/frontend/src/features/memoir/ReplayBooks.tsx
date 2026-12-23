import { LumiRecapSvg } from "./LumiRecapSvg";
import type { MemoirProgressMode } from "./memoirProgress";

interface ReplayBooksProps {
  year: number;
  onChoose: (mode: MemoirProgressMode) => void;
  onClose: () => void;
}

export function ReplayBooks({ year, onChoose, onClose }: ReplayBooksProps) {
  return <main className="lm-app-shell lm-replay">
    <button type="button" className="lm-btn-ghost" onClick={onClose}>← Back to Journey</button>
    <LumiRecapSvg variant="lantern" size={108} />
    <span className="lm-page-kicker">Lumi · {year}</span>
    <h1>Which part shall we replay?</h1>
    <div className="lm-replay-books">
      <button type="button" className="lm-volume lm-volume-recap" onClick={() => onChoose("recap")}>
        <small>01 · {year}</small><b aria-hidden="true">☼</b>
        <strong>Annual Recap</strong><span>Start at slide 1 →</span>
      </button>
      <button type="button" className="lm-volume" onClick={() => onChoose("storybook")}>
        <small>02 · {year}</small><b aria-hidden="true">☾</b>
        <strong>Living Storybook</strong><span>Bind your book →</span>
      </button>
    </div>
    <p>Replay starts a fresh reading. Your journal entries stay unchanged.</p>
  </main>;
}
