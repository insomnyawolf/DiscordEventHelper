import { DEFAULT_FORMAT, DEFAULT_COLOR } from './defaults.js';
import { nowUtc } from './timezone.js';
import { MINUTE_MS } from './time-units.js';

// The test pictures in res/, as full links built from where this file is served (local server or the live site).
const SAMPLE_PICTURE = new URL('../res/sample1.jpg', import.meta.url).href;
const SAMPLE_SPOILER_PICTURE = new URL('../res/sample2.jpg', import.meta.url).href;

/**
 * @param {number} minutes
 * @returns {string} that long from now, to the minute (ISO UTC)
 */
function fromNow(minutes) {
  return new Date(Date.parse(nowUtc()) + minutes * MINUTE_MS).toISOString();
}

// Starting points offered from the nav bar's Presets menu; choosing one copies it into the user's own presets.
export const EXAMPLES = [
  {
    name: 'Event Announcement',
    template:
      '# 🎲 Community Game Night\n' +
      'Join us for a relaxed evening of games, chat and good company!\n' +
      '\n' +
      '**📅 When:** {Start:F} ({Start:R})\n' +
      '**🚪 Doors open:** {Doors:t}\n' +
      '**🏁 Wraps up around:** {End:t}\n' +
      '\n' +
      '**What to bring**\n' +
      '- A good mood\n' +
      '- Snacks and something to drink\n' +
      '- A microphone if you have one (not required)\n' +
      '\n' +
      '> Can\'t make it? Let us know below so we can plan the teams.\n' +
      '-# Times show in your own time zone.',
    slots: [
      { id: 't1', label: 'Start', mode: 'fixed' },
      { id: 't2', label: 'Doors', mode: 'relative', refId: 't1', offsetMinutes: -15 },
      { id: 't3', label: 'End', mode: 'relative', refId: 't1', offsetMinutes: 180 }
    ]
  },
  {
    name: 'Event with Embed',
    // The message line is where mentions go (they only ping from the message); the embed holds the details.
    template: '⚔️ **Raid Night starts {Start:R}!** Details below.',
    embeds: [{
      title: 'Raid Night',
      color: '#ed4245',
      description:
      '**📅 Start:** {Start:F}\n' +
      '**🧭 Gather:** {Gather:t} | **🏁 Ends:** {End:t}\n' +
      '\n' +
      '**Before you join**\n' +
      '- Repair your gear and bring consumables\n' +
      '- Be in voice chat by {Gather:t}\n' +
      '- New to this raid? Read the guide first\n' +
      '\n' +
      'React ✅ to join, ❌ if you can\'t, ❔ if you\'re not sure.',
    }],
    slots: [
      { id: 't1', label: 'Start', mode: 'fixed' },
      { id: 't2', label: 'Gather', mode: 'relative', refId: 't1', offsetMinutes: -15 },
      { id: 't3', label: 'End', mode: 'relative', refId: 't1', offsetMinutes: 180 }
    ]
  },
  {
    // For testing the preview: uses (nearly) every markdown rule, tag style and slot kind at once.
    // Leaves out @everyone / @here, and its pings are switched off (its mentions are made-up ids). Its pictures are the ones
    // in res/, so Discord can only show them when the page is served from a public address.
    name: 'Everything (Test)',
    template:
      '# Heading 1\n' +
      '## Heading 2\n' +
      '### Heading 3\n' +
      '-# Small grey text with a {Start:R} timestamp\n' +
      'Plain text with **bold**, *italic*, _italic too_, __underline__, ~~strike~~ and ***bold italic***.\n' +
      'Nested: **bold with *italic* and __underline__ inside**, ||a spoiler with **bold** and `code`||.\n' +
      '**Bold that spans\nthree lines\nlike this**\n' +
      '\n' +
      'Inline `code with **no** formatting` and ``code with a ` backtick``.\n' +
      'Mentions: <@123456789012345678>, <@!123456789012345678>, <@&123456789012345678>, <#123456789012345678>.\n' +
      'Custom emoji: <:party:123456789012345678> <a:dance:123456789012345678>\n' +
      'Links: [masked **bold** link](https://example.com/page), <https://example.com/no-preview>, ' +
      'bare https://example.com/path?x=1&y=2. And an upload: https://cdn.discordapp.com/attachments/1/2/rules.pdf\n' +
      `A picture: ${SAMPLE_PICTURE}\n` +
      '\n' +
      'Every style: {Start:t} | {Start:T} | {Start:d} | {Start:D} | {Start:f} | {Start:F} | {Start:R}\n' +
      'Default style: {Start} | Slot with its own style: {Doors} | Chained: {End} | Before: {Warmup}\n' +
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
    pings: [],
    embeds: [{
      title: 'First embed: formatting',
      url: 'https://example.com/event',
      color: '#5865f2',
      description:
      '## Embed heading\n' +
      '**Bold**, *italic*, __underline__, ~~strike~~, ||spoiler||, `code`\n' +
      '> Quote in an embed\n' +
      '- List item\n' +
      '  - Nested\n' +
      '[Masked link](https://example.com) | <@&123456789012345678>\n' +
      'Starts {Start:F} ({Start:R}), ends {End:t}\n' +
      'Typed timestamp, no slot needed: <t:1767225600:F> (<t:1767225600:R>)',
      image: SAMPLE_PICTURE,
    }, {
      title: 'Second embed: edge cases',
      color: '#57f287',
      description:
      '-# Each line says what it should look like; "plain" means it stays as typed\n' +
      '#no space after it: plain\n' +
      '#### four hashes: plain\n' +
      '-#no space after it: plain\n' +
      '>no space after it: plain\n' +
      '>>>no space after it: plain\n' +
      '-no space after it: plain\n' +
      '1.no space after it: plain\n' +
      '\\# escaped heading: plain, without the backslash\n' +
      '\\> escaped quote: plain, without the backslash\n' +
      '\\- escaped list: plain, without the backslash\n' +
      '\\*escaped stars\\*, \\_, \\~, \\| and \\`: plain, without the backslashes\n' +
      '\\@everyone: plain, no ping\n' +
      '<b>not html</b> & &amp;: plain\n' +
      '* spaced stars * make a bullet, not italic\n' +
      'snake_case_name and file_name_here: plain\n' +
      '`||a|| <@123> **b**`: code, nothing formatted in it\n' +
      '[masked with a title](https://example.com/titled "the title"): a link, the title only on hover\n' +
      '(https://example.com/page): the parentheses are not part of the link\n' +
      'https://example.com/a.jpg.: the last dot is not part of the link\n' +
      '||[masked link](https://example.com/secret)||: a spoiler with a link in it\n' +
      '__underline with _italic_ inside__: both\n' +
      '~~strike with ||spoiler|| inside~~: both\n' +
      '🎉 **bold 🎉 emoji** 🎉: an emoji inside and around bold\n' +
      '||A spoiler that spans\ntwo lines||\n' +
      'Three blank lines follow:\n' +
      '\n\n\n' +
      'A very long word: Supercalifragilisticexpialidocious' + 'Wordwithoutanyspaces'.repeat(3) + '\n' +
      'A very long link: https://example.com/' + 'very-long-path-segment/'.repeat(4) + 'end\n' +
      '```\nA code block with no language\n```',
    }, {
      // No title. Its last line leaves a * open, which Discord carries into whatever follows: keep it last.
      color: '#fee75c',
      description:
      '-# Third embed: no title, the schedule and a picture\n' +
      '**Doors:** {Doors:t}\n' +
      '**Warmup:** {Warmup:t}\n' +
      '**Start:** {Start:t} ({Start:R})\n' +
      '**End:** {End:t}\n' +
      '**Sign-ups:** {Sign-ups open:d} to {Sign-ups close:f}\n' +
      '**Breaks:** {First break}, {Second break}\n' +
      '**Also at the start:** {Stream} and {Welcome speech and a few words from the hosts}\n' +
      '**Afterwards:** {🎉 Afterparty}, {Clean-up}, {Photos online}, {Next event}\n' +
      '**Tournament:** {Check-in:t}, {Tournament:t}, {Final:t}, {Prizes:t}. **Voting closes:** {Voting closes:R}\n' +
      'Overlapping: **bold *not italic** still*',
      image: SAMPLE_SPOILER_PICTURE,
    }],
    slots: [
      { id: 't1', label: 'Start', mode: 'fixed' },
      { id: 't2', label: 'Doors', mode: 'relative', refId: 't1', offsetMinutes: -30, style: 't' },
      { id: 't3', label: 'Warmup', mode: 'relative', refId: 't2', offsetMinutes: -15 },
      { id: 't4', label: 'End', mode: 'relative', refId: 't1', offsetMinutes: 150 },
      // For the timeline: times minutes and weeks apart, three at once, a long name, and slots that count from a later one.
      { id: 't5', label: 'Stream', mode: 'relative', refId: 't1', offsetMinutes: 0, style: 'F' },
      { id: 't6', label: 'Welcome speech and a few words from the hosts', mode: 'relative', refId: 't5', offsetMinutes: 0, style: 't' },
      { id: 't7', label: 'First break', mode: 'relative', refId: 't8', offsetMinutes: -45, style: 't' },
      { id: 't8', label: 'Second break', mode: 'relative', refId: 't4', offsetMinutes: -40, style: 't' },
      { id: 't9', label: '🎉 Afterparty', mode: 'relative', refId: 't4', offsetMinutes: 5, style: 'R' },
      { id: 't10', label: 'Clean-up', mode: 'relative', refId: 't9', offsetMinutes: 600, style: 'f' },
      { id: 't11', label: 'Sign-ups open', mode: 'relative', refId: 't12', offsetMinutes: -14 * 24 * 60, style: 'd' },
      { id: 't12', label: 'Sign-ups close', mode: 'relative', refId: 't1', offsetMinutes: -24 * 60 },
      { id: 't13', label: 'Photos online', mode: 'relative', refId: 't4', offsetMinutes: 3 * 24 * 60, style: 'd' },
      { id: 't14', label: 'Next event', mode: 'relative', refId: 't1', offsetMinutes: 28 * 24 * 60 },
      // For the groups and for undoing a removal: a second fixed slot in the middle of the first one's times, with slots
      // that count from it (one of them through another), and a third one on its own.
      { id: 't15', label: 'Tournament', mode: 'fixed', utc: fromNow(60) },
      { id: 't16', label: 'Check-in', mode: 'relative', refId: 't15', offsetMinutes: -20, style: 't' },
      { id: 't17', label: 'Final', mode: 'relative', refId: 't15', offsetMinutes: 75, style: 't' },
      { id: 't18', label: 'Prizes', mode: 'relative', refId: 't17', offsetMinutes: 30, style: 't' },
      { id: 't19', label: 'Voting closes', mode: 'fixed', utc: fromNow(2 * 24 * 60) }
    ]
  },
  {
    // Kept apart from "Everything": a spoilered link in the message makes Discord hide every embed behind a spoiler.
    name: 'Spoilers (Test)',
    template:
      'Text: ||a spoiler with **bold** and `code`||\n' +
      `A picture: ${SAMPLE_PICTURE}\n` +
      `A spoilered picture: ||${SAMPLE_SPOILER_PICTURE}||\n` +
      '-# The spoilered link hides both embeds below too',
    pings: [],
    embeds: [{
      title: 'Hidden embed',
      url: 'https://example.com/event',
      description: 'Its [link](https://example.com) opens only once shown. ||A spoiler in a spoiler||',
    }, {
      title: 'Hidden embed with a picture',
      color: '#ed4245',
      image: SAMPLE_PICTURE,
    }],
  }
];

/**
 * @typedef {{ id: string, label: string, mode: 'fixed' | 'relative', style: string,
 *   utc: string, refId: string, offsetMinutes: number }} SlotData
 * @typedef {{ title: string, url: string, color: string, description: string, image: string }} EmbedData
 *   one embed: `url` is the title's link, `image` a picture link
 * @typedef {'everyone' | 'roles' | 'users'} PingKind who a mention may notify (Discord's `allowed_mentions.parse`)
 * @typedef {{ template: string, globalFormat: string, embeds: EmbedData[], silent: boolean, hidePreviews: boolean,
 *   pings: PingKind[], slots: SlotData[] }} PresetContent
 *   `silent`: no push or desktop notifications; `hidePreviews`: no embeds at all (link previews and the embeds themselves)
 * @typedef {PresetContent & { id: string, name: string, updatedAt: number }} Preset
 */

/** @type {PingKind[]} every kind of mention, the default: all of them notify, as in Discord */
export const PING_KINDS = ['everyone', 'roles', 'users'];

/** The most embeds one message can carry. */
export const MAX_EMBEDS = 10;

/**
 * Embeds with every field present (missing ones empty, the colour the default), at most MAX_EMBEDS.
 * @param {Partial<EmbedData>[] | undefined} embeds
 * @returns {EmbedData[]}
 */
function cloneEmbeds(embeds) {
  const kept = (embeds || []).slice(0, MAX_EMBEDS);
  return kept.map(embed => ({
    title: embed.title || '',
    url: embed.url || '',
    color: embed.color || DEFAULT_COLOR,
    description: embed.description || '',
    image: embed.image || '',
  }));
}

/**
 * @param {any} value
 * @returns {number} the number it holds, 0 when it is none
 */
function finiteOr0(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

/**
 * Slots with every field present and valid (missing ones get defaults).
 * @param {Partial<SlotData>[] | undefined} slots
 * @returns {SlotData[]}
 */
function cloneSlots(slots) {
  return (slots || []).map((slot, index) => ({
    id: slot.id || `t${index + 1}`,
    label: slot.label || `Time ${index + 1}`,
    mode: slot.mode === 'relative' ? 'relative' : 'fixed',
    style: slot.style || '',
    utc: slot.utc || '',
    refId: (slot.mode === 'relative' && slot.refId) || '', // a fixed slot counts from nothing
    offsetMinutes: finiteOr0(slot.offsetMinutes),
  }));
}

/**
 * A preset's content in its stored shape: only the content fields (no id, name or times), every
 * missing one set to its default, embeds and slots cleaned and copied. The one place defaults live.
 * @param {Partial<PresetContent>} preset
 * @returns {PresetContent}
 */
export function normalizePreset(preset) {
  return {
    template: preset.template || '',
    globalFormat: preset.globalFormat || DEFAULT_FORMAT,
    embeds: cloneEmbeds(preset.embeds),
    silent: Boolean(preset.silent),
    hidePreviews: Boolean(preset.hidePreviews),
    pings: PING_KINDS.filter(kind => (preset.pings ?? PING_KINDS).includes(kind)),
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

/**
 * What a preset holds, with its slots in an order that doesn't depend on their times.
 * @param {Preset} preset
 * @returns {string}
 */
function orderlessKey(preset) {
  const slots = preset.slots.toSorted((a, b) => (a.id < b.id ? -1 : 1));
  return contentKey({ ...preset, slots });
}

/**
 * Whether two presets are the same but for when they were changed. The order of the slots doesn't count: it follows
 * from their times.
 * @param {Preset} a
 * @param {Preset} b
 * @returns {boolean}
 */
export function samePreset(a, b) {
  if (a === b) return true;
  return a.id === b.id && a.name === b.name && orderlessKey(a) === orderlessKey(b);
}

/** @returns {string} */
export function newPresetId() {
  const time = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 6);
  return `custom-${time}-${random}`;
}

/**
 * An empty preset: no text, no timestamps. It is what a fresh install starts with.
 * @returns {Preset}
 */
export function blankPreset() {
  return makePreset('Untitled');
}

/**
 * A preset ready for the library, stamped as changed now.
 * @param {string} name
 * @param {Partial<PresetContent>} [content] anything missing gets its default
 * @param {string} [id]
 * @returns {Preset}
 */
export function makePreset(name, content = {}, id = newPresetId()) {
  return { ...normalizePreset(content), id, name, updatedAt: Date.now() };
}
