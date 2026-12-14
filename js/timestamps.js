import { DEFAULT_FORMAT } from './defaults.js';
export function pad2(num) {
  return String(num).padStart(2, '0');
}

export function toLocalDatetimeInputValue(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) {
    return '';
  }
  return (
    dateObj.getFullYear() +
    '-' +
    pad2(dateObj.getMonth() + 1) +
    '-' +
    pad2(dateObj.getDate()) +
    'T' +
    pad2(dateObj.getHours()) +
    ':' +
    pad2(dateObj.getMinutes())
  );
}

export function datetimeLocalToUnix(datetimeLocal) {
  if (!datetimeLocal) return null;
  const ms = new Date(datetimeLocal).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.floor(ms / 1000);
}

export function recomputeRelativeTimestamps(slots) {
  const byId = new Map((slots || []).map(s => [s.id, s]));

  for (const slot of (slots || [])) {
    if (slot.mode === 'relative') {
      slot.datetimeLocal = '';
    }
  }

  // Resolve chains (up to slots.length passes)
  for (let pass = 0; pass < (slots || []).length; pass++) {
    let changed = false;
    for (const slot of slots) {
      if (slot.mode !== 'relative' || slot.datetimeLocal) continue;
      const ref = byId.get(slot.refId);
      if (!ref || !ref.datetimeLocal) continue;
      const refMs = new Date(ref.datetimeLocal).getTime();
      if (Number.isNaN(refMs)) continue;
      const offsetMs = (Number(slot.offsetMinutes) || 0) * 60 * 1000;
      slot.datetimeLocal = toLocalDatetimeInputValue(new Date(refMs + offsetMs));
      changed = true;
    }
    if (!changed) break;
  }
}

export function formatDiscordTag(slot, globalFormat, styleOverride) {
  const unix = datetimeLocalToUnix(slot?.datetimeLocal);
  if (unix === null) {
    return `[unset: ${slot?.label || '?'}]`;
  }
  const style = styleOverride || globalFormat || DEFAULT_FORMAT;
  return `<t:${unix}:${style}>`;
}
