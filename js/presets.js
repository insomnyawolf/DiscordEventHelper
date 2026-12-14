export const DEFAULT_PRESETS = [
  {
    id: 'weekly-event',
    name: 'Weekly Group Event',
    template:
      '📅 **Weekly Group Event**\n' +
      'Check-in: {t1}\n' +
      'Start: {t2} ({t2:R})\n\n' +
      'React below if you are joining!',
    globalFormat: 'F',
    embedMode: false,
    embedTitle: 'Weekly Group Event',
    embedColor: '#5865f2',
    slots: [
      { id: 't1', label: 'Check-in', mode: 'fixed', datetimeLocal: '', refId: '', offsetMinutes: 0 },
      { id: 't2', label: 'Start', mode: 'relative', datetimeLocal: '', refId: 't1', offsetMinutes: 30 }
    ]
  },
  {
    id: 'starting-soon',
    name: 'Starting Soon Reminder',
    template:
      '⚡ **Starting Soon!**\n' +
      'We kick off {t1:R} at {t1:t}.',
    globalFormat: 'f',
    embedMode: false,
    embedTitle: 'Starting Soon',
    embedColor: '#57f287',
    slots: [
      { id: 't1', label: 'Kickoff', mode: 'fixed', datetimeLocal: '', refId: '', offsetMinutes: 0 }
    ]
  },
  {
    id: 'raid-night',
    name: 'Raid Night (Embed)',
    template:
      '**Raid night is on!**\n' +
      'Gather: {t1:t} ({t1:R})\n' +
      'Pull: {t2:t}\n' +
      'Wrap-up: {t3:t}\n\n' +
      '✅ Accept · ❌ Decline · ❔ Tentative',
    globalFormat: 'F',
    embedMode: true,
    embedTitle: 'Raid Night',
    embedColor: '#ed4245',
    slots: [
      { id: 't1', label: 'Gather', mode: 'fixed', datetimeLocal: '', refId: '', offsetMinutes: 0 },
      { id: 't2', label: 'Pull', mode: 'relative', datetimeLocal: '', refId: 't1', offsetMinutes: 15 },
      { id: 't3', label: 'Wrap-up', mode: 'relative', datetimeLocal: '', refId: 't1', offsetMinutes: 180 }
    ]
  },
  {
    id: 'registration-deadline',
    name: 'Registration Deadline',
    template:
      '📝 **Registrations close {t1:R}**\n' +
      'Deadline: {t1:F}\n' +
      'Event starts: {t2:F}',
    globalFormat: 'f',
    embedMode: true,
    embedTitle: 'Registration Open',
    embedColor: '#faa61a',
    slots: [
      { id: 't1', label: 'Deadline', mode: 'fixed', datetimeLocal: '', refId: '', offsetMinutes: 0 },
      { id: 't2', label: 'Event', mode: 'relative', datetimeLocal: '', refId: 't1', offsetMinutes: 1440 }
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
export function toShareable(state) {
  return {
    template: state.template,
    globalFormat: state.globalFormat,
    embedMode: state.embedMode,
    embedTitle: state.embedTitle,
    embedColor: state.embedColor,
    embedLinks: [...(state.embedLinks || [])],
    slots: cloneSlots(state.slots),
  };
}

export function getAllPresets(customPresets, hiddenIds) {
  const hidden = new Set(hiddenIds || []);
  return DEFAULT_PRESETS.filter(p => !hidden.has(p.id)).concat(customPresets || []);
}