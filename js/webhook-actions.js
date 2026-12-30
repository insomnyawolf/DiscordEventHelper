import { buildWebhookPayload, postToTargets, findPings, limitProblem, LIMITS } from './webhook.js';
import { buildTemplateEditUrl } from './share.js';
import { DEFAULT_COLOR_INT } from './defaults.js';
import { confirmAction } from './confirm.js';
import { showToast, copyText } from './ui.js';

// What can be posted to a webhook: what to call it in toasts, how to build the payload, and what to say when it is too
// long (given limitProblem's words).
const PAYLOADS = {
  message: {
    label: 'Message',
    build: buildWebhookPayload,
    tooLong: problem => `${problem} Shorten it before sending.`,
  },
  link: {
    label: 'Edit link',
    build: buildEditLinkPayload,
    tooLong: () => `The edit link is too long to post (Discord allows ${LIMITS.description} characters). `
      + 'Use Copy Edit Link and share it another way.',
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
  const embed = {
    title: 'Edit Template',
    description: `[Open it in the editor](${url})`,
    color: DEFAULT_COLOR_INT,
  };
  return { content: '', embeds: [embed] };
}

/**
 * Shows how a send went: on each row, and in a toast.
 * @param {(HTMLElement & Record<string, any>)[]} rows the webhook-rows it went to
 * @param {keyof typeof PAYLOADS} kind
 * @param {(Error | null)[]} errors one per row, null where it was delivered
 */
function showResults(rows, kind, errors) {
  rows.forEach((row, index) => {
    const error = errors[index];
    if (kind === 'message') row.MessageFailed = Boolean(error);
    row.SetStatus(error ? 'error' : 'ok', error?.message ?? '');
  });

  const failures = errors.filter(Boolean);
  if (failures.length) {
    showToast(`Failed to send (${failures.length}/${rows.length}): ${failures[0].message}`, true);
    return;
  }
  const where = rows.length === 1 ? rows[0].DisplayName : `${rows.length} webhook(s)`;
  showToast(`${PAYLOADS[kind].label} sent to ${where}!`);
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
      const targets = rows.map(row => row.Data);
      const errors = await postToTargets(targets, payload);
      showResults(rows, kind, errors);
    } catch (error) {
      rows.forEach(row => row.SetStatus(''));
      showToast(`Failed to send: ${error.message}`, true);
    } finally {
      webhookInput.Busy = false;
    }
  }

  document.addEventListener('webhook-send', async (event) => {
    const { kind } = event.detail;
    const { label, build, tooLong } = PAYLOADS[kind];
    const rows = webhookInput.targetRows(kind);
    if (!rows.length) {
      showToast('Select at least one webhook with a URL.', true);
      return;
    }
    // Built before asking, so what gets confirmed is what gets sent.
    const payload = await build(getState());
    // Discord refuses a message with neither text nor embed, with a vague error.
    const isEmpty = !payload.embeds && !payload.files && !payload.content.trim();
    if (isEmpty) {
      showToast('Nothing to send: the message is empty.', true);
      return;
    }
    const problem = limitProblem(payload);
    if (problem) {
      showToast(tooLong(problem), true);
      return;
    }
    const isRetry = kind === 'message' && rows.some(row => row.MessageFailed);
    const names = rows.map(row => row.DisplayName).join(', ');
    // A ping reaches real people, and cannot be taken back by deleting the message.
    const hasPings = findPings(payload).length > 0;
    const isConfirmed = await confirmAction(
      isRetry ? 'Retry Failed Webhooks' : `Send ${label}`,
      `${isRetry ? 'Re-send to the' : 'Post to'} ${rows.length} webhook(s): ${names}?`,
      hasPings ? { confirm: 'Send and notify' } : undefined,
    );
    if (isConfirmed) send(rows, kind, payload);
  });

  document.addEventListener('copy-edit-link', () => {
    copyText(buildTemplateEditUrl(getState()), 'Edit link copied to clipboard!');
  });
}
