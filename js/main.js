
import {
  recomputeRelativeTimestamps,
} from './timestamps.js';
import { getAllPresets } from './presets.js';
import {
  buildWebhookPayload,
  postWebhookPayload,
  renderMessageText,
  STORAGE_STATE_KEY,
  STORAGE_WEBHOOK_KEY
} from './webhook.js';


function setStatus(message, isError) {
  const box = getEl('statusBox');
  if (!box) return;
  box.textContent = message;
  box.style.color = isError ? '#ed4245' : '#57f287';
}

function renderPreview() {
  const rendered = renderMessageText(state);
  const previewBox = getEl('previewBox');
  const rawBox = getEl('rawPreviewBox');
  const embedTitleInput = getEl('embedTitle');

  if (previewBox) {
    previewBox.textContent = rendered;
    previewBox.style.display = state.rawPreview ? 'none' : 'block';
  }
  if (rawBox) {
    const payload = buildWebhookPayload(state, embedTitleInput ? embedTitleInput.value : undefined);
    rawBox.textContent = JSON.stringify(payload, null, 2);
    rawBox.style.display = state.rawPreview ? 'block' : 'none';
  }
}



function renderPresetSelect() {
  const select = getEl('templateSelect');
  if (!select) return;
  select.innerHTML = '';

  for (const preset of getAllPresets(state.customPresets)) {
    const opt = document.createElement('option');
    opt.value = preset.id;
    opt.textContent = preset.name;
    select.appendChild(opt);
  }

  if (state.selectedPresetId) {
    select.value = state.selectedPresetId;
  }
}




function loadWebhookFromHashOrStorage() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#webhook=')) {
    const encoded = hash.slice('#webhook='.length);
    const decoded = decodeURIComponent(encoded).trim();
    if (decoded) {
      localStorage.setItem(STORAGE_WEBHOOK_KEY, decoded);
      history.replaceState(null, '', window.location.pathname + window.location.search);
      setStatus('Webhook loaded from setup link and saved locally.', false);
    }
  }

  const webhookInput = getEl('webhookUrl');
  if (webhookInput) {
    webhookInput.value = localStorage.getItem(STORAGE_WEBHOOK_KEY) || '';
  }
}

function copySetupLink() {
  const webhookInput = getEl('webhookUrl');
  const url = webhookInput ? webhookInput.value.trim() : '';
  if (!url) {
    setStatus('Enter a webhook URL first to generate a setup link.', true);
    return;
  }

  const baseUrl = window.location.origin + window.location.pathname + window.location.search;
  const setupLink = baseUrl + '#webhook=' + encodeURIComponent(url);

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(setupLink).then(
      function () {
        setStatus('Setup link copied to clipboard.', false);
      },
      function () {
        window.prompt('Copy this setup link:', setupLink);
      }
    );
  } else {
    window.prompt('Copy this setup link:', setupLink);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}


function syncControlsFromState() {
  const templateEl = getEl('templateText');
  const formatEl = getEl('globalFormat');
  const embedModeEl = getEl('embedMode');
  const embedTitleEl = getEl('embedTitle');
  const embedColorEl = getEl('embedColor');

  if (templateEl) templateEl.value = state.template;
  if (formatEl) formatEl.value = state.globalFormat;
  if (embedModeEl) embedModeEl.checked = Boolean(state.embedMode);
  if (embedTitleEl) embedTitleEl.value = state.embedTitle || '';
  if (embedColorEl) embedColorEl.value = state.embedColor || '#5865f2';
}

async function sendToDiscord() {
  const webhookInput = getEl('webhookUrl');
  const embedTitleInput = getEl('embedTitle');
  const webhookUrl = webhookInput ? webhookInput.value.trim() : '';

  if (!webhookUrl) {
    setStatus('Please enter a Discord webhook URL.', true);
    return;
  }

  recomputeRelativeTimestamps(state.slots);
  const payload = buildWebhookPayload(state, embedTitleInput ? embedTitleInput.value : undefined);

  setStatus('Sending to Discord...', false);
  try {
    await postWebhookPayload(webhookUrl, payload);
    setStatus('Message sent to Discord!', false);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setStatus('Failed to send: ' + message, true);
  }
}

function bindEvents() {
  const webhookInput = getEl('webhookUrl');
  if (webhookInput) {
    webhookInput.addEventListener('input', function () {
      localStorage.setItem(STORAGE_WEBHOOK_KEY, webhookInput.value.trim());
    });
  }

  getEl('copySetupLinkBtn')?.addEventListener('click', copySetupLink);

  getEl('templateSelect')?.addEventListener('change', function (e) {
    applyPresetById(e.target.value);
  });

  getEl('addPresetBtn')?.addEventListener('click', saveCurrentAsPreset);
  getEl('renamePresetBtn')?.addEventListener('click', renameCurrentPreset);
  getEl('deletePresetBtn')?.addEventListener('click', deleteCurrentPreset);
  getEl('exportTemplatesBtn')?.addEventListener('click', exportTemplatesJson);

  const importBtn = getEl('importTemplatesBtn');
  const importInput = getEl('importFileInput');
  if (importBtn && importInput) {
    importBtn.addEventListener('click', function () {
      importInput.click();
    });
    importInput.addEventListener('change', function (e) {
      const target = e.target;
      const file = target.files && target.files[0];
      importTemplatesJson(file);
      target.value = '';
    });
  }

  getEl('templateText')?.addEventListener('input', function (e) {
    state.template = e.target.value;
    renderPreview();
    saveState();
  });

  getEl('globalFormat')?.addEventListener('change', function (e) {
    state.globalFormat = e.target.value;
    renderPreview();
    saveState();
  });

  getEl('embedMode')?.addEventListener('change', function (e) {
    state.embedMode = e.target.checked;
    renderPreview();
    saveState();
  });

  getEl('embedTitle')?.addEventListener('input', function (e) {
    state.embedTitle = e.target.value;
    renderPreview();
    saveState();
  });

  getEl('embedColor')?.addEventListener('input', function (e) {
    state.embedColor = e.target.value;
    renderPreview();
    saveState();
  });

  getEl('addSlotBtn')?.addEventListener('click', addSlot);

  getEl('toggleRawBtn')?.addEventListener('click', function () {
    state.rawPreview = !state.rawPreview;
    renderPreview();
    saveState();
  });

  getEl('sendBtn')?.addEventListener('click', sendToDiscord);
}

function init() {
  loadState();
  loadWebhookFromHashOrStorage();
  renderPresetSelect();
  syncControlsFromState();
  bindEvents();
  renderSlots();
  renderPreview();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}