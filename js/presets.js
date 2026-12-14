export const DEFAULT_PRESETS = [
  {
    id: 'weekly-event',
    name: 'Weekly Group Event',
    template:
      '📅 **Weekly Group Event**\n' +
      'Check-in: {Check-in}\n' +
      'Start: {Start} ({Start:R})\n\n' +
      'React below if you are joining!',
    globalFormat: 'F',
    embedMode: false,
    embedTitle: 'Weekly Group Event',
    embedColor: '#5865f2',
    slots: [
      { id: 't1', label: 'Check-in', mode: 'fixed' },
      { id: 't2', label: 'Start', mode: 'relative', refId: 't1', offsetMinutes: 30 }
    ]
  },
  {
    id: 'starting-soon',
    name: 'Starting Soon Reminder',
    template:
      '⚡ **Starting Soon!**\n' +
      'We kick off {Kickoff:R} at {Kickoff:t}.',
    globalFormat: 'f',
    embedMode: false,
    embedTitle: 'Starting Soon',
    embedColor: '#57f287',
    slots: [
      { id: 't1', label: 'Kickoff', mode: 'fixed' }
    ]
  },
  {
    id: 'raid-night',
    name: 'Raid Night (Embed)',
    template:
      '**Raid night is on!**\n' +
      'Gather: {Gather:t} ({Gather:R})\n' +
      'Pull: {Pull:t}\n' +
      'Wrap-up: {Wrap-up:t}\n\n' +
      '✅ Accept · ❌ Decline · ❔ Tentative',
    globalFormat: 'F',
    embedMode: true,
    embedTitle: 'Raid Night',
    embedColor: '#ed4245',
    slots: [
      { id: 't1', label: 'Gather', mode: 'fixed' },
      { id: 't2', label: 'Pull', mode: 'relative', refId: 't1', offsetMinutes: 15 },
      { id: 't3', label: 'Wrap-up', mode: 'relative', refId: 't1', offsetMinutes: 180 }
    ]
  },
  {
    id: 'registration-deadline',
    name: 'Registration Deadline',
    template:
      '📝 **Registrations close {Deadline:R}**\n' +
      'Deadline: {Deadline:F}\n' +
      'Event starts: {Event:F}',
    globalFormat: 'f',
    embedMode: true,
    embedTitle: 'Registration Open',
    embedColor: '#faa61a',
    slots: [
      { id: 't1', label: 'Deadline', mode: 'fixed' },
      { id: 't2', label: 'Event', mode: 'relative', refId: 't1', offsetMinutes: 1440 }
    ]
  }
];

export function cloneSlots(slots) {
  return (slots || []).map(function (slot, index) {
    return {
      id: slot.id || 't' + (index + 1),
      label: slot.label || 'Time ' + (index + 1),
      mode: slot.mode === 'relative' ? 'relative' : 'fixed',
      style: slot.style || '',
      datetimeLocal: slot.datetimeLocal || '',
      refId: slot.refId || '',
      offsetMinutes: Number.isFinite(Number(slot.offsetMinutes)) ? Number(slot.offsetMinutes) : 0
    };
  });
}

// Single serialization used by saved presets, preset updates and edit links.
// `state.slots` is expected to be a fresh copy (timestampManager.getSlots()).
export function toShareable(state) {
  return {
    template: state.template,
    globalFormat: state.globalFormat,
    embedMode: state.embedMode,
    embedTitle: state.embedTitle,
    embedColor: state.embedColor,
    embedLinks: state.embedLinks,
    slots: state.slots,
  };
}

export function parseLinks(text) {
  return (text || '').split('\n').map(s => s.trim()).filter(Boolean);
}

export function getAllPresets(customPresets, hiddenIds) {
  const custom = customPresets || [];
  if (!hiddenIds?.length) return DEFAULT_PRESETS.concat(custom);
  const hidden = new Set(hiddenIds);
  return DEFAULT_PRESETS.filter(p => !hidden.has(p.id)).concat(custom);
}

// The one selection rule: wanted preset if visible, else the first visible one.
// If nothing is visible, the first built-in is un-hidden so there is always something to show.
export function resolveSelection(customPresets, hiddenIds, wantedId) {
  let hidden = hiddenIds || [];
  let all = getAllPresets(customPresets, hidden);
  if (all.length === 0) {
    hidden = hidden.filter(id => id !== DEFAULT_PRESETS[0].id);
    all = getAllPresets(customPresets, hidden);
  }
  return { preset: all.find(p => p.id === wantedId) ?? all[0], all, hidden };
}
