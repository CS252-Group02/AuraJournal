import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TOUR_STEPS, LUMI_POSES } from './lumiPoses.js';

const [today, history, reflection] = DEFAULT_TOUR_STEPS;

function tutorialStep({ pathname, search }, filtersOpen, hasText) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const toHistory = { number: 2, back: '/', next: '/history', action: 'Explore History' };
  switch (path) {
    case '/':
      return { ...today, number: 1, next: '/history', action: 'Skip to History' };
    case '/journal/new':
      if (hasText) return { ...toHistory, pose: 'writing', targetSelector: '.journal-editor-actions button[type="submit"]',
        title: 'Ready to keep this page?',
        body: 'Save journal adds these words to your real journal. You can exit the tutorial here and keep writing.' };
      return { ...toHistory, pose: 'writing', targetSelector: '#journal-content',
        title: 'Keep a small moment',
        body: 'Try a sentence about today. Add a title if you like, then choose Save journal to keep it. Leave the page blank to just explore.' };
    case '/record':
      return new URLSearchParams(search).has('draft')
        ? { ...toHistory, pose: 'writing', targetSelector: '.journal-editor-actions',
          title: 'Review your words', body: 'Check the transcript, make any edits, then review and save your journal.' }
        : { ...toHistory, pose: 'listening', targetSelector: '.record-trigger',
          title: 'Tell it in your own voice',
          body: 'Record uses your microphone. Tap Stop when you’re done, then review the transcript before saving. You can continue without recording.' };
    case '/history':
      return { ...history, number: 3, back: '/', next: '/reflection', action: 'Weekly Reflection',
        ...(filtersOpen && { title: 'Narrow your search', targetSelector: '.history-categories',
          body: 'Try a category to see matching pages. Choose All journals to include every category again.' }) };
    case '/reflection':
      return { ...reflection, number: 4, back: '/history', action: 'Finish',
        ...(new URLSearchParams(search).has('week') && { title: 'You’ve turned back a week',
          body: 'Use the right arrow to move forward again. Whenever you need a refresher, open my note and choose Tutorial.' }) };
    default:
      if (/^\/journal\/[^/]+$/.test(path)) return { ...toHistory, pose: 'reading',
        targetSelector: '.entry-paper', title: 'A page to return to',
        body: 'You can revisit this journal from Today or find it alongside your other entries in History.' };
      return null;
  }
}

// Keep the controls usable while the person interacts with the real page.
function useSpotlight(selector, card) {
  useEffect(() => {
    const panel = card.current;
    if (!panel || !selector) return;
    let target;
    function position() {
      const rect = target?.getBoundingClientRect();
      const above = rect && rect.top > window.innerHeight - rect.bottom;
      panel.classList.toggle('is-above', Boolean(above));
      const space = panel.offsetWidth + 40;
      const center = rect && rect.left > space ? rect.left - space / 2
        : rect && window.innerWidth - rect.right > space ? rect.right + space / 2
        : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      panel.style.left = Math.max(12, Math.min(center - panel.offsetWidth / 2,
        window.innerWidth - panel.offsetWidth - 12)) + 'px';
    }
    function sync() {
      const element = document.querySelector(selector);
      if (element === target) return;
      target?.removeAttribute('data-lumi-highlight');
      target = element;
      target?.setAttribute('data-lumi-highlight', '');
      if (!target?.matches('button[type=submit]')) target?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      position();
    }
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.getElementById('app-content'), { childList: true, subtree: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      observer.disconnect();
      target?.removeAttribute('data-lumi-highlight');
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [selector, card]);
}

export default function LumiTutorial({ location, visit, onClose }) {
  const card = useRef(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hasText, setHasText] = useState(false);
  const step = tutorialStep(location, filtersOpen, hasText);
  useSpotlight(step?.targetSelector, card);
  useEffect(() => {
    if (!step) { onClose(); return; }
    function escape(event) {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onClose, Boolean(step)]);
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    const editor = document.getElementById('journal-content');
    if (editor) {
      const update = () => setHasText(Boolean(editor.value.trim()));
      update();
      editor.addEventListener('input', update);
      return () => editor.removeEventListener('input', update);
    }
    const filters = document.querySelector('.history-filter-panel');
    if (!filters) return;
    const update = () => setFiltersOpen(filters.open);
    update();
    filters.addEventListener('toggle', update);
    return () => filters.removeEventListener('toggle', update);
  }, []);

  if (!step) return null;
  return <aside className="lumi-tutorial" ref={card} tabIndex={-1} role="dialog"
    aria-label="Lumi tutorial" aria-describedby="lumi-instruction">
    <header>
      <img src={'/lumi/' + LUMI_POSES[step.pose].fileName} alt="" width="52" height="52" />
      <div>
        <small>Lumi’s tutorial · {step.number} of 4</small>
        <h2>{step.title}</h2>
      </div>
      <button className="lumi-icon-close" aria-label="Exit tutorial" type="button" onClick={onClose}>×</button>
    </header>
    <p id="lumi-instruction" aria-live="polite">{step.body}</p>
    <footer>
      {step.back && <button type="button" className="lumi-btn-ghost" onClick={() => visit(step.back)}>
        {step.back === '/' ? 'Today' : 'History'}
      </button>}
      <button type="button" className="lumi-btn-primary"
        onClick={() => step.next ? visit(step.next) : onClose()}>{step.action}</button>
    </footer>
  </aside>;
}
