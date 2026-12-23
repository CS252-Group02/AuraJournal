import React, { useEffect, useState } from "react";
import { MemoirEntryArt } from "./MemoirEntryArt";
import type { ChapterArc, SideStory } from "./types";

export interface StoryModalProps {
  story: SideStory | null;
  arc: ChapterArc | null;
  reducedMotion?: boolean;
  onClose: () => void;
  onNavigate: (direction: -1 | 1) => void;
}

const VOICE_BAR_HEIGHTS = [36, 62, 48, 86, 70, 44, 92, 58, 76, 42, 82, 64, 52, 88, 60, 40, 74, 54, 68, 38];

function isDomReducedMotion(): boolean {
  if (typeof document !== "undefined" && document.documentElement?.getAttribute("data-motion") === "reduced") {
    return true;
  }
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  return false;
}

export const StoryModal: React.FC<StoryModalProps> = ({
  story,
  arc,
  reducedMotion = false,
  onClose,
  onNavigate,
}) => {
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);

  const isReduced = Boolean(reducedMotion || isDomReducedMotion());

  useEffect(() => {
    setVoicePlaying(false);
    setVoiceProgress(0);
  }, [story?.id]);

  useEffect(() => {
    if (!story) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, story]);

  useEffect(() => {
    if (!voicePlaying) return;
    const interval = window.setInterval(() => {
      setVoiceProgress((prev) => {
        if (prev + 1 >= VOICE_BAR_HEIGHTS.length) {
          setVoicePlaying(false);
          return 0;
        }
        return prev + 1;
      });
    }, 180);
    return () => window.clearInterval(interval);
  }, [voicePlaying]);

  if (!story || !arc) return null;
  const idx = arc.sideStories.findIndex((s) => s.id === story.id);

  return (
    <div
      className={`lm-modal-backdrop${isReduced ? " is-reduced-motion" : ""}`}
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <article className="lm-story-card" onClick={(e) => e.stopPropagation()}>
        <header className="lm-story-header">
          <div>
            <span className="lm-story-meta">
              {arc.title} · {story.date} · {story.mood}
            </span>
            <h3>{story.title}</h3>
          </div>
          <button type="button" className="lm-close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="lm-modal-art-frame">
          <MemoirEntryArt imageUrl={story.imageUrl} sceneType={story.sceneType} alt={story.title} />
        </div>

        {story.hasVoice && (
          <div className="lm-voice-strip">
            <button
              type="button"
              className="lm-btn-primary lm-voice-play-btn"
              onClick={() => setVoicePlaying((p) => !p)}
            >
              {voicePlaying ? "⏸ Playing" : "▶ Voice"}
            </button>
            <div className="lm-voice-bars" aria-hidden="true">
              {VOICE_BAR_HEIGHTS.map((heightPct, barIdx) => (
                <span
                  key={barIdx}
                  className={barIdx < voiceProgress ? "is-played" : ""}
                  style={{ height: `${heightPct}%` }}
                />
              ))}
            </div>
            <span className="lm-voice-dur">{story.voiceDuration ?? "0:42"}</span>
          </div>
        )}

        <div className="lm-story-body">
          {story.fullText.map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </div>

        <footer className="lm-story-footer">
          <button
            type="button"
            className="lm-btn-ghost"
            disabled={idx <= 0}
            onClick={() => onNavigate(-1)}
          >
            ← Previous Moment
          </button>
          <span className="lm-story-index">
            {idx + 1} / {arc.sideStories.length}
          </span>
          <button
            type="button"
            className="lm-btn-ghost"
            disabled={idx >= arc.sideStories.length - 1}
            onClick={() => onNavigate(1)}
          >
            Next Moment →
          </button>
        </footer>
      </article>
    </div>
  );
};
