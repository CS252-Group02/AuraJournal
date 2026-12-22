import { prefersReducedMotion } from '../../lib/motion.js';
import { playPageTurn } from '../../lib/pageTurnSound.js';

export const SPREAD_QUERY = '(min-width: 1180px)';
const DURATION = 820, EASING = 'cubic-bezier(.45, .05, .25, 1)', SCROLLERS = '.book-scroll, .book-facing';
const SETTLE = 420, BUSY = '.book-spread :is([aria-busy="true"], .aj-skeletons, .dashboard-status)';

function freeze(element) {
  const box = element.getBoundingClientRect(), copy = element.cloneNode(true);
  const scroll = [...element.querySelectorAll(SCROLLERS)].map(node => node.scrollTop);
  const sources = element.querySelectorAll('img, canvas'), targets = copy.querySelectorAll('img, canvas');
  sources.forEach((source, index) => {
    const target = targets[index], frame = source.getBoundingClientRect();
    if (!target || !frame.width || !frame.height) return;
    const canvas = document.createElement('canvas');
    canvas.className = target.className;
    canvas.width = source.naturalWidth || source.width || 1;
    canvas.height = source.naturalHeight || source.height || 1;
    Object.assign(canvas.style, { display: 'block', width: `${frame.width}px`, height: `${frame.height}px` });
    try { canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height); }
    catch { canvas.style.background = 'var(--aj-soft)'; }
    target.replaceWith(canvas);
  });
  copy.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  copy.removeAttribute('id');
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  let root = copy;
  for (let node = element.parentElement; node && !node.classList.contains('book'); node = node.parentElement) {
    const shell = node.cloneNode(false);
    shell.removeAttribute('id');
    shell.style.display = 'contents';
    shell.append(root);
    root = shell;
  }
  return { copy, root, box, scroll };
}

function restoreScroll(frozen) {
  frozen.copy.querySelectorAll(SCROLLERS).forEach((node, index) => { node.scrollTop = frozen.scroll[index] || 0; });
}

export function capturePages(book, direction) {
  if (!book || !['forward', 'back'].includes(direction) || prefersReducedMotion() ||
      !globalThis.matchMedia?.(SPREAD_QUERY).matches || typeof book.animate !== 'function') return null;
  const left = book.querySelector('.book-left'), right = book.querySelector('.book-right');
  return left && right ? { direction, left: freeze(left), right: freeze(right) } : null;
}

function layer(className, ...children) {
  const node = document.createElement('div');
  node.className = className;
  node.append(...children);
  return node;
}

function shade(angle, near, far) {
  const node = layer('book-turn-shade');
  node.style.background = `linear-gradient(${angle}deg, color-mix(in srgb, var(--aj-shadow) ${near}%, transparent), color-mix(in srgb, var(--aj-shadow) ${far}%, transparent) 40%, color-mix(in srgb, var(--aj-shadow) ${Math.round(far * 1.8)}%, transparent))`;
  return node;
}

export function turnPage(book, host, snapshot) {
  const veil = layer('book-turn book-turn-veil');
  [snapshot.left, snapshot.right].forEach(frozen => {
    Object.assign(frozen.copy.style, { position: 'absolute', margin: '0', left: `${frozen.box.left}px`, top: `${frozen.box.top}px`,
      width: `${frozen.box.width}px`, height: `${frozen.box.height}px` });
    veil.append(frozen.root);
  });
  host.append(veil);
  [snapshot.left, snapshot.right].forEach(restoreScroll);
  const started = performance.now();
  let frame = 0, stop = null;
  const go = () => {
    if (book.querySelector(BUSY) && performance.now() - started < SETTLE) { frame = requestAnimationFrame(go); return; }
    frame = 0;
    stop = flip(book, host, snapshot);
    veil.remove();
  };
  frame = requestAnimationFrame(go);
  return () => { cancelAnimationFrame(frame); veil.remove(); stop?.(); };
}

function flip(book, host, { direction, left, right }) {
  const forward = direction === 'forward';
  const landing = book.querySelector(forward ? '.book-left' : '.book-right');
  if (!landing) return null;
  const fresh = freeze(landing), bookBox = book.getBoundingClientRect();
  const top = Math.max(bookBox.top, 0), bottom = Math.min(bookBox.bottom, window.innerHeight);
  if (bottom - top < 80) return null;
  const staying = forward ? left : right, turning = forward ? right : left;
  const place = (frozen, x) => {
    Object.assign(frozen.copy.style, { position: 'absolute', margin: '0', left: `${x}px`, top: `${frozen.box.top - top}px`,
      width: `${frozen.box.width}px`, height: `${frozen.box.height}px` });
    return frozen.root;
  };
  const region = (className, box) => {
    const node = layer(className);
    Object.assign(node.style, { left: `${box.left - bookBox.left}px`, width: `${box.width}px` });
    return node;
  };
  const toSpine = forward ? 90 : 270, fromSpine = forward ? 270 : 90;
  const frontShade = shade(toSpine, 45, 12), backShade = shade(fromSpine, 45, 12);
  const holdShade = shade(fromSpine, 34, 0), castShade = shade(toSpine, 40, 0);
  const hold = region('book-turn-hold', staying.box);
  hold.append(place(staying, 0), holdShade);
  const cast = region('book-turn-cast', turning.box);
  cast.append(castShade);
  const leaf = region(`book-turn-leaf ${forward ? 'is-forward' : 'is-back'}`, turning.box);
  const front = layer('book-turn-face is-front', place(turning, 0), frontShade);
  const back = layer('book-turn-face is-back', place(fresh, 0), backShade);
  leaf.append(front, back);
  const root = layer('book-turn', hold, cast, leaf);
  root.setAttribute('aria-hidden', 'true');
  Object.assign(root.style, { left: `${bookBox.left}px`, top: `${top}px`, width: `${bookBox.width}px`, height: `${bottom - top}px` });
  host.append(root);
  [staying, turning, fresh].forEach(restoreScroll);
  const timing = { duration: DURATION, easing: EASING, fill: 'forwards' }, view = 'perspective(3200px)';
  const turn = leaf.animate([
    { transform: `${view} rotateY(0deg)` },
    { transform: `${view} rotateY(${forward ? -90 : 90}deg) translateZ(20px)`, offset: .5 },
    { transform: `${view} rotateY(${forward ? -180 : 180}deg)` },
  ], timing);
  playPageTurn();
  frontShade.animate([{ opacity: 0 }, { opacity: 1, offset: .5 }, { opacity: 1 }], timing);
  backShade.animate([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }], timing);
  castShade.animate([{ opacity: 1 }, { opacity: 0, offset: .6 }, { opacity: 0 }], timing);
  holdShade.animate([{ opacity: 0 }, { opacity: 0, offset: .4 }, { opacity: 1 }], timing);
  const finish = () => root.remove();
  turn.finished.then(finish, finish);
  return () => { turn.cancel(); finish(); };
}
