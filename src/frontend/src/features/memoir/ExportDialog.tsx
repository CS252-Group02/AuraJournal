import { useEffect, useRef, useState } from "react";
import { subscribeAuthChanges } from "../../lib/api.js";
import { exportMemoirHtml, type ExportMemoirHtmlOptions } from "./exportMemoirHtml";

export function ExportDialog({onClose, ...book}: ExportMemoirHtmlOptions & {onClose: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [exportingHtml, setExportingHtml] = useState(false);
  const [exportError, setExportError] = useState("");
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const unsubscribe = subscribeAuthChanges(() => pending.current?.abort());
    return () => {
      pending.current?.abort();
      unsubscribe();
      el.close();
    };
  }, []);

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setExportingHtml(true);
    setExportError("");
    try {
      await exportMemoirHtml({...book, signal: controller.signal});
      if (!controller.signal.aborted) onClose();
    } catch {
      if (!controller.signal.aborted) setExportError("Download failed. Please try again.");
    } finally {
      pending.current = null;
      setExportingHtml(false);
    }
  }

  return <dialog ref={dialog} className="lm-export" role="dialog" aria-modal="true"
      aria-labelledby="lm-export-title" onCancel={onClose}>
    <h2 id="lm-export-title">Export your {book.recapData.year} storybook to HTML?</h2>
    <p>Your offline copy includes private journal text and available pictures. Keep it somewhere safe.</p>
    {exportError && <p role="alert">{exportError}</p>}
    <button type="button" className="lm-btn-primary" disabled={exportingHtml} onClick={download}>
      {exportingHtml ? "Exporting…" : "Export as HTML"}
    </button>
    <button type="button" className="lm-btn-ghost" onClick={onClose}>Keep exploring</button>
  </dialog>;
}
