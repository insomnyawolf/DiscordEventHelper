import { buildWebhookPayload, postToTargets, findPings, limitProblem, LIMITS } from './webhook.js';
import { buildTemplateEditUrl } from './share.js';
import { DEFAULT_COLOR_INT } from './defaults.js';
import { confirmAction } from './confirm.js';
import { showToast, copyText } from './ui.js';

// What can be posted to a webhook: what to call it in toasts, how to build the payload, and what to say when it is too long (given limitProblem's words).
const PAYLOADS = {
  message: { label: 'Message', build: buildWebhookPayload, tooLong: problem => `${problem} Shorten it before sending.` },
  link: {
    label: 'Edit link',
    build: buildEditLinkPayload,
    tooLong: () => `The edit link is too long to post (Discord allows ${LIMITS.description} characters). Use Copy Edit Link and share it another way.`,
  },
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
    webhookInput.Busy = true;
    try {
      rows.forEach(row => row.SetStatus('sending'));
      const errors = await postToTargets(rows.map(row => ({ url: row.Url, username: row.Username, avatarUrl: row.AvatarUrl })), payload);
      rows.forEach((row, i) => {
        if (kind === 'message') row.MessageFailed = Boolean(errors[i]);
        row.SetStatus(errors[i] ? 'error' : 'ok', errors[i]?.message ?? '');
      });

      const failed = errors.filter(Boolean);
      if (failed.length) {
        showToast(`Failed to send (${failed.length}/${rows.length}): ${failed[0].message}`, true);
      } else {
        const where = rows.length === 1 ? rows[0].DisplayName : `${rows.length} webhook(s)`;
        showToast(`${PAYLOADS[kind].label} sent to ${where}!`);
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
    const { label, build, tooLong } = PAYLOADS[kind];
    const rows = webhookInput.targetRows(kind);
    if (!rows.length) {
      showToast('Select at least one webhook with a URL.', true);
      return;
    }
    // Built before asking, so what gets confirmed is what gets sent.
    const payload = await build(getState());
    // Discord refuses a message with neither text nor embed, with a vague error.
    if (!payload.embeds && !payload.files && !payload.content.trim()) {
      showToast('Nothing to send: the message is empty.', true);
      return;
    }
    const problem = limitProblem(payload);
    if (problem) {
      showToast(tooLong(problem), true);
      return;
    }
    const retry = kind === 'message' && rows.some(row => row.MessageFailed);
    const names = rows.map(row => row.DisplayName).join(', ');
    // A ping reaches real people, and cannot be taken back by deleting the message.
    const pings = findPings(payload);
    const ok = await confirmAction(
      retry ? 'Retry Failed Webhooks' : `Send ${label}`,
      `${retry ? 'Re-send to the' : 'Post to'} ${rows.length} webhook(s): ${names}?`,
      pings.length ? { confirm: 'Send and notify' } : undefined,
    );
    if (ok) send(rows, kind, payload);
  });

  document.addEventListener('copy-edit-link', () => copyText(buildTemplateEditUrl(getState()), 'Edit link copied to clipboard!'));
}
