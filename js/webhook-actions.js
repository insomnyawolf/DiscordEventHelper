import { buildWebhookPayload, postToTargets, findPings, textLimit } from './webhook.js';
import { buildTemplateEditUrl } from './share.js';
import { confirmAction } from './confirm.js';
import { showToast, copyText } from './ui.js';

// What can be posted to a webhook: what to call it in toasts, and how to build the payload.
const PAYLOADS = {
  message: { label: 'Message', build: buildWebhookPayload },
  link: { label: 'Edit link', build: async (state) => ({ content: `[Edit Template](${await buildTemplateEditUrl(state)})` }) },
};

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
  async function send(rows, kind) {
    if (webhookInput.Busy) return; // a send is already in flight
    const { label, build } = PAYLOADS[kind];
    webhookInput.Busy = true;
    try {
      const payload = await build(getState());
      rows.forEach(row => row.SetStatus('sending'));
      const errors = await postToTargets(rows.map(row => ({ url: row.Url, username: row.Username, avatarUrl: row.AvatarUrl })), payload);
      rows.forEach((row, i) => row.SetStatus(errors[i] ? 'error' : 'ok', errors[i]?.message ?? ''));

      const failed = errors.filter(Boolean);
      if (failed.length) {
        showToast(`Failed to send (${failed.length}/${rows.length}): ${failed[0].message}`, true);
      } else {
        const where = rows.length === 1 ? (rows[0].Name || 'webhook') : `${rows.length} webhook(s)`;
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
    if (kind === 'message') {
      const payload = buildWebhookPayload(getState());
      const { text, limit } = textLimit(payload);
      // Discord refuses an empty plain message with a vague error. (An embed always has its title.)
      if (!payload.embeds && !text.trim()) {
        showToast('Nothing to send: the message is empty.', true);
        return;
      }
      if (text.length > limit) {
        showToast(`Message is ${text.length} characters, Discord's limit is ${limit}. Shorten it before sending.`, true);
        return;
      }
    }
    const retry = rows.some(row => row.Failed);
    const names = rows.map(row => row.Name || 'unnamed').join(', ');
    // A ping reaches real people, and cannot be taken back by deleting the message.
    const pings = kind === 'message' ? findPings(buildWebhookPayload(getState())) : [];
    const warning = pings.length ? `\n\n⚠️ This message will notify: ${pings.join(', ')}. Make sure that is intended.` : '';
    const ok = await confirmAction(
      retry ? 'Retry Failed Webhooks' : `Send ${PAYLOADS[kind].label}`,
      `${retry ? 'Re-send to the' : 'Post to'} ${rows.length} webhook(s): ${names}?${warning}`,
      pings.length ? { confirm: 'Send and notify' } : undefined,
    );
    if (ok) send(rows, kind);
  });

  document.addEventListener('copy-edit-link', () => copyText(buildTemplateEditUrl(getState()), 'Edit link copied to clipboard!'));
}
