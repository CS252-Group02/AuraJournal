export function runDate(now = new Date()) {
  return `${now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}
