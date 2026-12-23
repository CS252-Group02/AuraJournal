import { createRoot } from "react-dom/client";
import { useState } from "react";
import { LivingMemoirApp } from "./LivingMemoirApp";
import { photos } from "./OfflineEntryArt";
import type { ExportMemoirHtmlOptions } from "./exportMemoirHtml";

const payload = document.getElementById("memoir-data")!;
const book: Pick<ExportMemoirHtmlOptions, "bookTitle" | "recapData" | "chapters"> &
  { photos: string[] } = JSON.parse(payload.textContent!);
payload.remove();
photos.push(...book.photos);

function Reader() {
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState(false);
  if (open) return <LivingMemoirApp offline initialTitle={book.bookTitle} initialStage="toc"
    recapData={book.recapData} chapters={book.chapters}
    onBackToRecap={() => { setOpen(false); setOpening(false); }} />;
  return <main className="lm-app-shell lm-offline-cover">
    <button type="button" className={`lm-volume ${opening ? "is-opening" : ""}`}
      onClick={() => {
        if (opening) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setOpen(true);
        setOpening(true);
        setTimeout(() => setOpen(true), 440);
      }}>
      <small>{book.recapData.year} · AURAJOURNAL</small>
      <b aria-hidden="true">☾</b>
      <strong>{book.bookTitle}</strong>
      <span>{book.chapters.length} chapters · {book.recapData.pagesWritten} pages</span>
      <span>Open storybook →</span>
    </button>
  </main>;
}

createRoot(document.getElementById("root")!).render(<Reader />);
