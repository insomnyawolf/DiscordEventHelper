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
      {
        id: 't1',
        label: 'Check-in',
        mode: 'fixed',
        datetimeLocal: '',
        refId: '',
        offsetMinutes: 0
      },
      {
        id: 't2',
        label: 'Start',
        mode: 'relative',
        datetimeLocal: '',
        refId: 't1',
        offsetMinutes: 30
      }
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
      {
        id: 't1',
        label: 'Kickoff',
        mode: 'fixed',
        datetimeLocal: '',
        refId: '',
        offsetMinutes: 0
      }
    ]
  }
];

export function cloneSlots(slots) {
  return (slots || []).map(function (slot, index) {
    return {
      id: slot.id || 't' + (index + 1),
      label: slot.label || 'Time ' + (index + 1),
      mode: slot.mode === 'relative' ? 'relative' : 'fixed',
      datetimeLocal: slot.datetimeLocal || '',
      refId: slot.refId || '',
      offsetMinutes: Number.isFinite(Number(slot.offsetMinutes)) ? Number(slot.offsetMinutes) : 0
    };
  });
}

export function getAllPresets(customPresets) {
  return DEFAULT_PRESETS.concat(customPresets || []);
}