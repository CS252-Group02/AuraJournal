import { adjacentBookSection } from './bookPages.js';

export const LINE_DELTA_PX = 40;
export const PAGE_DELTA_PX = 800;
export const WHEEL_THRESHOLD = 30;
export const GESTURE_IDLE_MS = 180;
export const TURN_COOLDOWN_MS = 450;

function elementFromTarget(target) {
  return target && target.nodeType === 3 ? target.parentElement : target;
}

export function normalizeWheelDelta(event, viewportHeight = globalThis.innerHeight || PAGE_DELTA_PX) {
  const scale = event.deltaMode === 1 ? LINE_DELTA_PX : event.deltaMode === 2 ? viewportHeight : 1;
  return {
    x: (Number(event.deltaX) || 0) * scale,
    y: (Number(event.deltaY) || 0) * scale,
  };
}

export function hasOpenBookOverlay(target, container) {
  if (container?.ownerDocument?.querySelector?.('dialog[open]')) return true;
  const element = elementFromTarget(target);
  if (element?.closest?.('dialog')) return true;
  const popover = element?.closest?.('[popover]');
  if (popover) {
    try {
      if (popover.matches?.(':popover-open')) return true;
    } catch { /* Ignore unsupported pseudo-classes in non-browser environments. */ }
  }
  return false;
}

export function hasVerticalScrollRegion(target, container, getStyle = globalThis.getComputedStyle) {
  for (let current = elementFromTarget(target); current && current !== container; current = current.parentElement) {
    const overflowY = getStyle?.(current)?.overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
      if ((current.scrollTop || 0) > 0 || (current.scrollHeight || 0) - (current.clientHeight || 0) > 1) {
        return true;
      }
    }
  }
  return false;
}

export function createBookWheelController({
  getPath,
  onNavigate,
  confirmNavigation = () => true,
  now = () => Date.now(),
  getStyle = globalThis.getComputedStyle,
} = {}) {
  let accumulated = 0;
  let lastEventAt = -Infinity;
  let locked = false;
  let lockedUntil = -Infinity;

  function reset() {
    accumulated = 0;
    lastEventAt = -Infinity;
    locked = false;
    lockedUntil = -Infinity;
  }

  function handleWheel(event, container) {
    if (!event || !container || !onNavigate || event.defaultPrevented) return false;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    if (event.target && typeof container.contains === 'function' && !container.contains(event.target)) return false;

    if (hasOpenBookOverlay(event.target, container)) {
      accumulated = 0;
      return false;
    }

    const viewportHeight = container.ownerDocument?.defaultView?.innerHeight || globalThis.innerHeight || PAGE_DELTA_PX;
    const { x, y } = normalizeWheelDelta(event, viewportHeight);
    if (!y || Math.abs(x) >= Math.abs(y)) return false;

    if (hasVerticalScrollRegion(event.target, container, getStyle)) {
      accumulated = 0;
      return false;
    }

    const timestamp = now();
    const idle = timestamp - lastEventAt >= GESTURE_IDLE_MS;
    if (locked) {
      if (!idle || timestamp < lockedUntil) {
        lastEventAt = timestamp;
        accumulated = 0;
        event.preventDefault?.();
        return false;
      }
      locked = false;
    }

    if (idle || (accumulated !== 0 && Math.sign(y) !== Math.sign(accumulated))) {
      accumulated = 0;
    }
    lastEventAt = timestamp;
    accumulated += y;
    if (Math.abs(accumulated) < WHEEL_THRESHOLD) return false;

    const destination = adjacentBookSection(getPath(), accumulated > 0 ? 1 : -1);
    accumulated = 0;
    if (!destination) return false;

    event.preventDefault?.();
    const allowed = confirmNavigation();
    const settledAt = now();
    locked = true;
    lockedUntil = settledAt + TURN_COOLDOWN_MS;
    lastEventAt = settledAt;
    if (!allowed) return false;

    onNavigate(destination);
    return true;
  }

  return { handleWheel, reset };
}
