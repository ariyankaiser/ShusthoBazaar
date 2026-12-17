// SQLite CURRENT_TIMESTAMP values look like "2026-12-11 10:50:31" and are in UTC
// but carry no timezone marker, so the browser would read them as local time.
export function parseServerDate(value) {
  if (!value) return null;
  const text = String(value);
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text);
  const date = new Date(hasZone ? text : `${text.replace(' ', 'T')}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value, fallback = 'Date unavailable') {
  const date = parseServerDate(value);
  return date ? date.toLocaleString() : fallback;
}

export function formatDate(value, fallback = 'Date unavailable') {
  const date = parseServerDate(value);
  return date ? date.toLocaleDateString() : fallback;
}
