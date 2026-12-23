import { useEffect, useRef } from "react";
import { LumiRecapSvg } from "./LumiRecapSvg";

interface StorybookPromptProps {
  year: number;
  resumeMode: "recap" | "storybook";
  hasStorybook: boolean;
  storyCompleted: boolean;
  onContinue: () => void;
  onRestart: () => void;
  restartError?: string;
  restartPending?: boolean;
}

export function StorybookPrompt({
  year,
  resumeMode,
  hasStorybook,
  storyCompleted,
  onContinue,
  onRestart,
  restartError = "",
  restartPending = false,
}: StorybookPromptProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isRecapResume = resumeMode === "recap";
  const title = isRecapResume
    ? "Your Recap is right where you left it"
    : storyCompleted
      ? "Lumi has reached the end of your trail"
      : hasStorybook
        ? "Lumi is ready to continue your trail"
        : "Your Storybook is ready to be named";
  const description = isRecapResume
    ? "Continue from your saved Recap page, or restart the journey from the cover."
    : storyCompleted
      ? "Review your Storybook, or restart the journey from the Recap cover."
      : hasStorybook
        ? "Pick up where Lumi left off, or restart the journey from the Recap cover."
        : "Continue naming your Storybook, or restart the journey from the Recap cover.";
  const continueLabel = isRecapResume
    ? "Continue Annual Recap →"
    : storyCompleted
      ? "Review Storybook →"
      : hasStorybook
        ? "Continue Storybook →"
        : "Continue Naming →";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="lm-storybook-prompt"
      aria-labelledby="lm-storybook-prompt-title"
      aria-describedby="lm-storybook-prompt-description"
      onCancel={(event) => {
        event.preventDefault();
        onContinue();
      }}
    >
      <LumiRecapSvg variant="lantern" size={88} ariaLabel="Lumi holding a lantern" />
      <span className="lm-page-kicker">Lumi · {year}</span>
      <h2 id="lm-storybook-prompt-title">{title}</h2>
      <p id="lm-storybook-prompt-description">{description}</p>
      <div className="lm-storybook-prompt-actions">
        <button type="button" className="lm-btn-primary" onClick={onContinue}>
          {continueLabel}
        </button>
        {restartError && <p role="alert">{restartError}</p>}
        <button type="button" className="lm-btn-ghost" onClick={onRestart} disabled={restartPending}>
          {restartPending ? "Restarting…" : "Restart Everything"}
        </button>
      </div>
    </dialog>
  );
}
