import { DEFAULT_FORMAT, DEFAULT_COLOR } from './defaults.js';

// The test pictures in res/, as full links built from where this file is served (local server or the live site).
const SAMPLE_PICTURE = new URL('../res/sample1.jpg', import.meta.url).href;
const SAMPLE_SPOILER_PICTURE = new URL('../res/sample2.jpg', import.meta.url).href;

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
  },
  {
    // For testing the preview: uses (nearly) every markdown rule, tag style and slot kind at once.
    // Leaves out @everyone / @here (sending it would ping the whole channel). Its pictures are the ones
    // in res/, so Discord can only show them when the page is served from a public address.
    id: 'kitchen-sink',
    name: 'Everything (Test)',
    template:
      '# Heading 1\n' +
      '## Heading 2\n' +
      '### Heading 3\n' +
      '-# Small grey text with a {Start:R} timestamp\n' +
      'Plain text with **bold**, *italic*, _italic too_, __underline__, ~~strike~~ and ***bold italic***.\n' +
      'Nested: **bold with *italic* and __underline__ inside**, ||a spoiler with **bold** and `code`||.\n' +
      'Overlapping: **bold *not italic** still*. Escaped: \\*not italic\\*, \\# not a heading.\n' +
      'Words stay whole: snake_case_name and file_name_here.\n' +
      '**Bold that spans\nthree lines\nlike this**\n' +
      '\n' +
      'Inline `code with **no** formatting` and ``code with a ` backtick``.\n' +
      'Mentions: <@123456789012345678>, <@!123456789012345678>, <@&123456789012345678>, <#123456789012345678>.\n' +
      'Custom emoji: <:party:123456789012345678> <a:dance:123456789012345678>\n' +
      'Links: [masked **bold** link](https://example.com/page), <https://example.com/no-preview>, ' +
      'bare https://example.com/path?x=1&y=2. And an upload: https://cdn.discordapp.com/attachments/1/2/rules.pdf\n' +
      `A picture: ${SAMPLE_PICTURE}\n` +
      `A spoilered picture: ||${SAMPLE_SPOILER_PICTURE}||\n` +
      '\n' +
      'Every style: {Start:t} · {Start:T} · {Start:d} · {Start:D} · {Start:f} · {Start:F} · {Start:R}\n' +
      'Default style: {Start} · Slot with its own style: {Doors} · Chained: {End} · Before: {Warmup}\n' +
      'Unknown tag (shows red in the editor): {Nope}\n' +
      '\n' +
      '- Bullet\n' +
      '  - Nested bullet with *italic*\n' +
      '    - Third level\n' +
      '* Star bullet\n' +
      '1. First\n' +
      '2. Second\n' +
      '  1. Nested number\n' +
      '3) Third, with a parenthesis\n' +
      '\n' +
      '> A quote with **bold**\n' +
      '> ### A heading in a quote\n' +
      '> - a list in a quote\n' +
      '> -# small text in a quote\n' +
      '\n' +
      'Code block mid-line: ```js\nconst inline = true;\n```\n' +
      '```css\n' +
      '/* nothing here is formatted: **not bold** <@1> {Start} */\n' +
      '> not a quote\n' +
      '# not a heading\n' +
      '```\n' +
      '>>> Everything from here on is quoted,\n' +
      '## even headings\n' +
      '- and lists\n' +
      'ends at {End:t}.',
    globalFormat: 'F',
    embedMode: true,
    embedTitle: 'Everything (Test) embed',
    embedUrl: 'https://example.com/event',
    embedColor: '#5865f2',
    embedDescription:
      '## Embed heading\n' +
      '**Bold**, *italic*, __underline__, ~~strike~~, ||spoiler||, `code`\n' +
      '> Quote in an embed\n' +
      '- List item\n' +
      '  - Nested\n' +
      '[Masked link](https://example.com) · <@&123456789012345678>\n' +
      'Starts {Start:F} ({Start:R}), ends {End:t}\n' +
      'Typed timestamp, no slot needed: <t:1767225600:F> (<t:1767225600:R>)\n' +
      '\n' +
      '-# Edge cases (in the embed, as the message is near Discord\'s 2000 characters): the next lines stay plain text unless they say otherwise\n' +
      '#no space · #### four hashes\n' +
      '-#no space\n' +
      '>no space\n' +
      '>>>no space\n' +
      '-no space\n' +
      '1.no space\n' +
      '<b>not html</b> & &amp; stay as typed\n' +
      'More escapes: \\_ \\~ \\| \\` \\@everyone (no ping)\n' +
      'Not italic, spaces just inside: * spaced stars *\n' +
      '`code with ||no spoiler|| and <@123> and **no bold**`\n' +
      'Link edges: [masked with a title](https://example.com/titled "the title") · ' +
      '(see https://example.com/page) · https://example.com/a.jpg. · ||[hidden masked link](https://example.com/secret)||\n' +
      'Mixed: __underline with _italic_ inside__ · ~~strike with ||spoiler|| inside~~ · 🎉 **bold 🎉 emoji** 🎉\n' +
      '||A spoiler that spans\ntwo lines||\n' +
      'Three blank lines follow:\n' +
      '\n\n\n' +
      'A very long word: Supercalifragilisticexpialidocious' + 'Wordwithoutanyspaces'.repeat(3) + '\n' +
      'A very long link: https://example.com/' + 'very-long-path-segment/'.repeat(4) + 'end\n' +
      '```\nA code block with no language\n```',
    embedImage: SAMPLE_PICTURE,
    slots: [
      { id: 't1', label: 'Start', mode: 'fixed' },
      { id: 't2', label: 'Doors', mode: 'relative', refId: 't1', offsetMinutes: -30, style: 't' },
      { id: 't3', label: 'Warmup', mode: 'relative', refId: 't2', offsetMinutes: -15 },
      { id: 't4', label: 'End', mode: 'relative', refId: 't1', offsetMinutes: 150 }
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

/**
 * A preset's content in its stored shape: only the content fields (no id, name or times), optional
 * ones filled in, slots cleaned and copied.
 * @param {Partial<PresetContent>} preset
 * @returns {PresetContent}
 */
export function normalizePreset(preset) {
  return {
    template: preset.template,
    globalFormat: preset.globalFormat,
    embedMode: preset.embedMode,
    embedTitle: preset.embedTitle,
    embedUrl: preset.embedUrl || '',
    embedColor: preset.embedColor,
    embedDescription: preset.embedDescription || '',
    embedImage: preset.embedImage || '',
    slots: cloneSlots(preset.slots),
  };
}

/**
 * What a preset holds, as a comparable string (name and times excluded): answers "did this really
 * change?" without caring about field order or missing optional fields.
 * @param {Partial<PresetContent>} preset
 * @returns {string}
 */
export function contentKey(preset) {
  return JSON.stringify(normalizePreset(preset));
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
