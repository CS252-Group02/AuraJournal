import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { transcriptSegments, transcriptText } from './transcriptState.js';
import AudioPlayback from './AudioPlayback.jsx';
import LiveTranscriptText from './LiveTranscriptText.jsx';
import { createTranscriptScroll } from './transcriptScroll.js';

export default function TranscriptView({ model }) {
  const { phase, transcript, capture, capabilities, flow } = model;
  const { finalizedTranscript, interimTranscript } = transcriptText(transcript);
  const segments = useMemo(() => transcriptSegments(transcript), [transcript]);
  const [scroller] = useState(() => createTranscriptScroll());
  const area = useRef(null), following = useRef(true), programmaticScroll = useRef(false);
  const [showLatest, setShowLatest] = useState(false);
  const review = ['transcribing', 'review'].includes(phase);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => {
      scroller.cancel();
      if (query.matches && following.current && area.current) scroller.follow(area.current, true);
    };
    query?.addEventListener('change', update);
    return () => { query?.removeEventListener('change', update); scroller.cancel(); };
  }, [scroller]);
  useEffect(() => {
    if (phase === 'ready' || phase === 'connecting') {
      scroller.cancel();
      following.current = true;
      programmaticScroll.current = true;
      setShowLatest(false);
      area.current?.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (review) scroller.cancel();
  }, [phase, review, scroller]);
  useLayoutEffect(() => {
    if (following.current && !review) scrollToLatest();
  }, [finalizedTranscript, interimTranscript, phase, review]);
  function followLatest() {
    following.current = true; setShowLatest(false);
    scrollToLatest();
  }
  function scrollToLatest() {
    if (!area.current) return;
    programmaticScroll.current = true;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    scroller.follow(area.current, Boolean(reducedMotion));
  }
  function pauseFollowing() {
    const el = area.current;
    // Cancel an in-flight smooth scroll before wheel/touch/keyboard/scrollbar input.
    programmaticScroll.current = false;
    following.current = false;
    scroller.cancel();
    setShowLatest(el.scrollHeight > el.clientHeight);
  }
  return (
    <section className="record-transcript" aria-label="Live transcript">
      {!review && (
        <>
          <span className="visually-hidden" aria-live="polite" aria-atomic="false">{finalizedTranscript}</span>
          <div className="record-live" ref={area} role="region" aria-label="Live transcript" tabIndex={0}
            onWheel={pauseFollowing} onTouchStart={pauseFollowing} onPointerDown={pauseFollowing}
            onKeyDown={event => {
              if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) pauseFollowing();
            }}
            onScroll={() => {
              if (programmaticScroll.current) return;
              const el = area.current;
              // A late event from a cancelled smooth scroll must not resume following.
              // Once paused, only the explicit Follow latest action resumes it.
              if (el.scrollHeight - el.scrollTop - el.clientHeight >= 48) following.current = false;
              setShowLatest(!following.current);
            }}>
            <LiveTranscriptText {...segments} animate={phase === 'recording' && model.transcriptionActive}
              caret={phase === 'recording' && model.transcriptionActive} />
            {!finalizedTranscript && !interimTranscript && <p className="record-transcript-hint">
              {phase === 'recording' && model.transcriptionActive ? 'Listening for your words…'
                : phase === 'recording' ? model.uploadAfterStop
                  ? 'Recording…'
                  : capabilities.uploadAvailable ? 'Live transcription stopped. Your audio is still recording; stop to review and choose whether to transcribe it.'
                  : 'Live transcription is unavailable. Your audio is still recording; stop to review and write your journal.'
                  : phase === 'finalizing' ? 'Finishing…'
                    : ''}
            </p>}
          </div>
          {showLatest && <button type="button" className="record-action" onClick={followLatest}>Follow latest text</button>}
          {phase === 'proofreading' && <button className="record-action" type="button" onClick={flow.useOriginal}>Review original now</button>}
        </>
      )}
      {capture.url && <AudioPlayback key={capture.url} url={capture.url} />}
    </section>
  );
}
