import { buildWebhookPayload, postToTargets, findPings, limitProblem, LIMITS, FLAGS } from './webhook.js';
import { buildTemplateEditUrl } from './share.js';
import { DEFAULT_COLOR_INT } from './defaults.js';
import { confirmAction } from './confirm.js';
import { showToast, copyText } from './ui.js';

// What can be posted to a webhook: what to call it in toasts, and how to build the payload.
const PAYLOADS = {
  message: { label: 'Message', build: buildWebhookPayload },
  link: { label: 'Edit link', build: buildEditLinkPayload },
};

/**
 * The edit link as a post. It goes in an embed's text, which holds 4096 characters against the message's
 * 2000, so long templates still fit; always the embed, so there is one shape to think about.
 * @param {import('./presets.js').PresetContent & { presetName?: string }} state
 * @returns {Promise<{ content: string, embeds: { title: string, description: string, color: number }[] }>}
 */
async function buildEditLinkPayload(state) {
  const url = await buildTemplateEditUrl(state);
  return { content: '', embeds: [{ title: 'Edit Template', description: `[Open it in the editor](${url})`, color: DEFAULT_COLOR_INT }] };
}

/**
 * A note for the confirm dialog when some times have already passed (say, a preset reused without moving its dates).
 * @param {import('./presets.js').SlotData[]} slots resolved slots
 * @returns {string} empty when every time is still ahead
 */
function pastWarning(slots) {
  const now = Date.now();
  const past = slots.filter(s => s.utc && Date.parse(s.utc) < now).map(s => s.label);
  return past.length ? `\n\n⏰ Already in the past: ${past.join(', ')}.` : '';
}

/**
 * Wires everything that sends to, or shares for, the webhooks: the toolbar's Send / Retry Failed / Send Link
 * (`webhook-send`, which carries the kind of payload) and Copy Edit Link (`copy-edit-link`).
 * `getState` supplies the current editor state.
 * @param {object} deps
 * @param {HTMLElement & Record<string, any>} deps.webhookInput the <webhook-input> element
 * @param {() => import('./presets.js').PresetContent & { presetName?: string }} deps.getState
 * @returns {void}
 */
export function setupWebhookActions({ webhookInput, getState }) {
  async function send(rows, kind, payload) {
    if (webhookInput.Busy) return; // a send is already in flight
    const { label } = PAYLOADS[kind];
    webhookInput.Busy = true;
    try {
      rows.forEach(row => row.SetStatus('sending'));
      const errors = await postToTargets(rows.map(row => ({ url: row.Url, username: row.Username, avatarUrl: row.AvatarUrl })), payload);
      rows.forEach((row, i) => row.SetStatus(errors[i] ? 'error' : 'ok', errors[i]?.message ?? ''));

      const failed = errors.filter(Boolean);
      if (failed.length) {
        showToast(`Failed to send (${failed.length}/${rows.length}): ${failed[0].message}`, true);
      } else {
        const where = rows.length === 1 ? (rows[0].DisplayName || 'webhook') : `${rows.length} webhook(s)`;
        showToast(`${label} sent to ${where}!`);
      }
    } catch (err) {
      rows.forEach(row => row.SetStatus(''));
      showToast(`Failed to send: ${err.message}`, true);
    } finally {
      webhookInput.Busy = false;
    }
  }

  document.addEventListener('webhook-send', async (e) => {
    const { kind } = e.detail;
    const rows = webhookInput.targetRows(kind);
    if (!rows.length) {
      showToast('Select at least one webhook with a URL.', true);
      return;
    }
    // Built before asking, so what gets confirmed is what gets sent.
    const payload = await PAYLOADS[kind].build(getState());
    // Discord refuses a message with neither text nor embed, with a vague error.
    if (!payload.embeds && !payload.content.trim()) {
      showToast('Nothing to send: the message is empty.', true);
      return;
    }
    const tooLong = limitProblem(payload);
    if (tooLong) {
      showToast(kind === 'link'
        ? `The edit link is too long to post (Discord allows ${LIMITS.description} characters). Use Copy Edit Link and share it another way.`
        : `${tooLong} Shorten it before sending.`, true);
      return;
    }
    const retry = rows.some(row => row.Failed);
    const names = rows.map(row => row.DisplayName || 'unnamed').join(', ');
    // A ping reaches real people, and cannot be taken back by deleting the message.
    const pings = kind === 'message' ? findPings(payload) : [];
    const silently = payload.flags & FLAGS.SUPPRESS_NOTIFICATIONS ? ' (silently: no push or desktop notification)' : '';
    const warning = (pings.length ? `\n\n⚠️ This message will mention: ${pings.join(', ')}${silently}. Make sure that is intended.` : '')
      + (kind === 'message' ? pastWarning(getState().slots) : '');
    const ok = await confirmAction(
      retry ? 'Retry Failed Webhooks' : `Send ${PAYLOADS[kind].label}`,
      `${retry ? 'Re-send to the' : 'Post to'} ${rows.length} webhook(s): ${names}?${warning}`,
      pings.length ? { confirm: 'Send and notify' } : undefined,
    );
    if (ok) send(rows, kind, payload);
  });

  document.addEventListener('copy-edit-link', () => copyText(buildTemplateEditUrl(getState()), 'Edit link copied to clipboard!'));
}
