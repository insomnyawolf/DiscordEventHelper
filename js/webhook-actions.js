import { buildWebhookPayload, postToTargets } from './webhook.js';
import { buildTemplateEditUrl } from './share.js';
import { confirmAction } from './confirm.js';
import { showToast, copyText } from './ui.js';

// What can be posted to a webhook: what to call it in toasts, and how to build the payload.
const PAYLOADS = {
  message: { label: 'Message', build: buildWebhookPayload },
  link: { label: 'Edit link', build: async (state) => ({ content: `[Edit Template](${await buildTemplateEditUrl(state)})` }) },
};

/**
 * Wires everything that sends to, or shares for, the webhooks: one row's buttons (`webhook-send`),
 * Send to All / Retry Failed (`webhook-send-all`) and Copy Edit Link (`copy-edit-link`).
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
      const errors = await postToTargets(rows.map(row => row.Url), payload);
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

  document.addEventListener('webhook-send', (e) => send([e.target], e.detail.kind));

  document.addEventListener('webhook-send-all', async () => {
    const rows = webhookInput.sendAllRows;
    if (!rows.length) {
      showToast('Please enter at least one Discord webhook URL.', true);
      return;
    }
    const retry = rows.some(row => row.Failed);
    const names = rows.map(row => row.Name || 'unnamed').join(', ');
    const ok = await confirmAction(
      retry ? 'Retry Failed Webhooks' : 'Send to All Webhooks',
      `${retry ? 'Re-send to the' : 'Post to'} ${rows.length} webhook(s): ${names}?`,
    );
    if (ok) send(rows, 'message');
  });

  document.addEventListener('copy-edit-link', () => copyText(buildTemplateEditUrl(getState()), 'Edit link copied to clipboard!'));
}
