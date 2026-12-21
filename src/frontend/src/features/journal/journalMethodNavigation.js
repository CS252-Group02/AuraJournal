export function handleJournalMethodKey(event) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const offset = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
  if (!offset) return false;

  const navigation = event.currentTarget;
  const focused = event.target?.closest?.('a[href]');
  if (!focused || !navigation.contains(focused)) return false;

  const links = [...navigation.querySelectorAll('a[href]')];
  const destination = links[links.indexOf(focused) + offset];
  if (!destination) return false;
  event.preventDefault();
  if (destination.getAttribute('aria-current') === 'page') destination.focus({ preventScroll: true });
  else destination.click();
  return true;
}
