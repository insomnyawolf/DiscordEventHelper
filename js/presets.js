import { DEFAULT_FORMAT, DEFAULT_COLOR } from './defaults.js';

// Starting points offered from the nav bar's Examples menu; choosing one copies it into the user's own presets.
export const EXAMPLES = [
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
    embedColor: DEFAULT_COLOR,
    embedDescription: '',
    embedImage: '',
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
    globalFormat: DEFAULT_FORMAT,
    embedMode: false,
    embedTitle: 'Starting Soon',
    embedColor: '#57f287',
    embedDescription: '',
    embedImage: '',
    slots: [
      { id: 't1', label: 'Kickoff', mode: 'fixed' }
    ]
  },
  {
    id: 'raid-night',
    name: 'Raid Night (Embed)',
    template: '**Raid night is on!** Gather {Gather:R}.',
    globalFormat: 'F',
    embedMode: true,
    embedTitle: 'Raid Night',
    embedColor: '#ed4245',
    embedDescription:
      'Gather: {Gather:t} ({Gather:R})\n' +
      'Pull: {Pull:t}\n' +
      'Wrap-up: {Wrap-up:t}\n\n' +
      '✅ Accept · ❌ Decline · ❔ Tentative',
    embedImage: '',
    slots: [
      { id: 't1', label: 'Gather', mode: 'fixed' },
      { id: 't2', label: 'Pull', mode: 'relative', refId: 't1', offsetMinutes: 15 },
      { id: 't3', label: 'Wrap-up', mode: 'relative', refId: 't1', offsetMinutes: 180 }
    ]
  },
  {
    id: 'registration-deadline',
    name: 'Registration Deadline',
    template: '📝 **Registrations close {Deadline:R}**',
    globalFormat: DEFAULT_FORMAT,
    embedMode: true,
    embedTitle: 'Registration Open',
    embedColor: '#faa61a',
    embedDescription:
      'Deadline: {Deadline:F}\n' +
      'Event starts: {Event:F}',
    embedImage: '',
    slots: [
      { id: 't1', label: 'Deadline', mode: 'fixed' },
      { id: 't2', label: 'Event', mode: 'relative', refId: 't1', offsetMinutes: 1440 }
    ]
  }
];

/**
 * @typedef {{ id: string, label: string, mode: 'fixed' | 'relative', style: string,
 *   utc: string, refId: string, offsetMinutes: number }} SlotData
 * @typedef {{ template: string, globalFormat: string, embedMode: boolean, embedTitle: string,
 *   embedUrl: string, embedColor: string, embedDescription: string, embedImage: string, slots: SlotData[] }} PresetContent
 * @typedef {PresetContent & { id: string, name: string, updatedAt: number }} Preset
 */

/**
 * Slots with every field present and valid (missing ones get defaults).
 * @param {Partial<SlotData>[] | undefined} slots
 * @returns {SlotData[]}
 */
export function cloneSlots(slots) {
  return (slots || []).map(function (slot, index) {
    return {
      id: slot.id || 't' + (index + 1),
      label: slot.label || 'Time ' + (index + 1),
      mode: slot.mode === 'relative' ? 'relative' : 'fixed',
      style: slot.style || '',
      utc: slot.utc || '',
      refId: slot.refId || '',
      offsetMinutes: Number.isFinite(Number(slot.offsetMinutes)) ? Number(slot.offsetMinutes) : 0
    };
  });
}

// Single serialization used by saved presets, preset updates and edit links.
// `state.slots` is expected to be a fresh copy (timestampManager.getSlots()).
/**
 * @param {PresetContent} state
 * @returns {PresetContent}
 */
export function toShareable(state) {
  return {
    template: state.template,
    globalFormat: state.globalFormat,
    embedMode: state.embedMode,
    embedTitle: state.embedTitle,
    embedUrl: state.embedUrl,
    embedColor: state.embedColor,
    embedDescription: state.embedDescription,
    embedImage: state.embedImage,
    slots: state.slots,
  };
}

// What a preset holds, as a comparable string (name and timestamps excluded): lets "did this
// really change?" be answered without caring about field order or missing optional fields.
/**
 * @param {PresetContent} preset
 * @returns {string}
 */
export function contentKey(preset) {
  return JSON.stringify(normalizePreset(preset));
}

// The stored shape of a preset's content (optional fields filled in, slots cleaned).
/**
 * @param {Partial<PresetContent>} preset
 * @returns {PresetContent}
 */
export function normalizePreset(preset) {
  return {
    ...toShareable(preset),
    embedUrl: preset.embedUrl || '',
    embedDescription: preset.embedDescription || '',
    embedImage: preset.embedImage || '',
    slots: cloneSlots(preset.slots),
  };
}

/** @returns {string} */
export function newPresetId() {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * An empty preset: no text, no timestamps. It is what a fresh install starts with.
 * @param {string} [name]
 * @returns {Preset}
 */
export function blankPreset(name = 'Untitled') {
  return {
    id: newPresetId(),
    name,
    template: '',
    globalFormat: DEFAULT_FORMAT,
    embedMode: false,
    embedTitle: '',
    embedColor: DEFAULT_COLOR,
    embedUrl: '',
    embedDescription: '',
    embedImage: '',
    slots: [],
    updatedAt: Date.now(),
  };
}
