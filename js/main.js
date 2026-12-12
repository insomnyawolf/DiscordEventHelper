import { DEFAULT_PRESETS, cloneSlots } from './presets.js';
import {
  buildWebhookPayload,
  postWebhookPayload,
  STORAGE_STATE_KEY,
} from './webhook.js';

function showToast(message, isError = false) {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.cssText = `
    padding: 0.75rem 1rem;
    border-radius: 0.5rem;
    font-size: 0.875rem;
    font-weight: 500;
    color: #fff;
    background: ${isError ? '#f23f42' : '#23a55a'};
    box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.3);
    pointer-events: auto;
  `;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

async function compressState(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  const stream = new CompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const buf = await new Response(stream.readable).arrayBuffer();
  const bin = String.fromCharCode(...new Uint8Array(buf));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function decompressState(b64) {
  const std = b64.replaceAll('-', '+').replaceAll('_', '/');
  const bin = atob(std);
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  writer.write(bytes);
  writer.close();
  const text = await new Response(stream.readable).text();
  return JSON.parse(text);
}

async function loadSavedState() {
  const hash = window.location.hash || '';
  if (hash.startsWith('#t=')) {
    try {
      const parsed = await decompressState(hash.slice(3));
      history.replaceState(null, '', window.location.pathname + window.location.search);
      return parsed;
    } catch {
      // ignore invalid compressed hash
    }
  }
  if (hash.startsWith('#template=')) {
    try {
      const json = decodeURIComponent(hash.slice('#template='.length));
      const parsed = JSON.parse(json);
      history.replaceState(null, '', window.location.pathname + window.location.search);
      return parsed;
    } catch {
      // ignore invalid template hash
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore corrupt state
  }
  return null;
}

async function buildTemplateEditUrl(state) {
  const shareable = {
    template: state.template,
    globalFormat: state.globalFormat,
    embedMode: state.embedMode,
    embedTitle: state.embedTitle,
    embedColor: state.embedColor,
    embedLinks: state.embedLinks,
    slots: state.slots,
  };
  const compressed = await compressState(shareable);
  return `${window.location.origin}${window.location.pathname}#t=${compressed}`;
}

async function init() {
  await Promise.all([
    customElements.whenDefined('navigation-bar'),
    customElements.whenDefined('webhook-input'),
    customElements.whenDefined('template-system'),
    customElements.whenDefined('timestamp-manager'),
    customElements.whenDefined('timestamp-manager-item'),
    customElements.whenDefined('live-preview'),
    customElements.whenDefined('confirm-modal'),
    customElements.whenDefined('save-template'),
  ]);

  const navBar = document.querySelector('navigation-bar');
  const webhookInput = document.querySelector('webhook-input');
  const templateSystem = document.querySelector('template-system');
  const timestampManager = document.querySelector('timestamp-manager');
  const livePreview = document.querySelector('live-preview');
  const confirmModal = document.querySelector('confirm-modal');
  const saveModal = document.querySelector('save-template');
  const importInput = document.getElementById('importJsonInput');
  const embedLinksInput = document.getElementById('embedLinksInput');

  const saved = await loadSavedState();
  const fallback = DEFAULT_PRESETS[0];
  let customPresets = saved?.customPresets || [];

  const getCurrentState = () => ({
    ...templateSystem.state,
    embedLinks: (embedLinksInput?.value || '').split('\n').map(s => s.trim()).filter(Boolean),
    globalFormat: timestampManager.globalFormat,
    slots: timestampManager.getSlots(),
    customPresets,
  });

  const syncAll = () => {
    const state = getCurrentState();
    templateSystem.updateChips(state.slots);
    livePreview.updatePreview(state);
    localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
  };

  // Initial hydration
  const initialPresetId = saved?.selectedPresetId || fallback.id;
  templateSystem.setPresets(customPresets, initialPresetId);
  templateSystem.applyData(saved || fallback);
  if (embedLinksInput) embedLinksInput.value = (saved?.embedLinks || []).join('\n');
  timestampManager.globalFormat = saved?.globalFormat || fallback.globalFormat;
  timestampManager.setSlots(cloneSlots(saved?.slots || fallback.slots));
  navBar.setWebhookStatus(Boolean(webhookInput.value));
  syncAll();

  // Event wiring
  document.addEventListener('toast', (e) => showToast(e.detail.message, e.detail.isError));
  document.addEventListener('webhook-change', (e) => navBar.setWebhookStatus(Boolean(e.detail.url)));
  document.addEventListener('slots-change', syncAll);
  document.addEventListener('slot-id-change', (e) => {
    const { oldId, newId } = e.detail;
    const escaped = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`\\{${escaped}(:[a-zA-Z])?\\}`, 'g');
    templateSystem.textarea.value = templateSystem.textarea.value.replace(
      pattern,
      (_, style) => `{${newId}${style || ''}}`
    );
    syncAll();
  });
  document.addEventListener('template-change', syncAll);
  embedLinksInput?.addEventListener('input', syncAll);

  document.addEventListener('preset-select', (e) => {
    const preset = e.detail.preset;
    templateSystem.applyData(preset);
    timestampManager.globalFormat = preset.globalFormat || 'f';
    timestampManager.setSlots(cloneSlots(preset.slots));
    syncAll();
  });

  document.addEventListener('save-preset-request', async () => {
    const name = await saveModal.open();
    if (!name) return;
    const current = getCurrentState();
    const id = 'custom-' + Date.now();
    customPresets = [...customPresets, {
      id,
      name,
      template: current.template,
      globalFormat: current.globalFormat,
      embedMode: current.embedMode,
      embedTitle: current.embedTitle,
      embedColor: current.embedColor,
      slots: cloneSlots(current.slots),
    }];
    templateSystem.setPresets(customPresets, id);
    syncAll();
    showToast(`Saved preset "${name}"`);
  });

  document.addEventListener('update-preset-request', (e) => {
    const target = customPresets.find(p => p.id === e.detail.id);
    if (!target) return;
    const current = getCurrentState();
    target.template = current.template;
    target.globalFormat = current.globalFormat;
    target.embedMode = current.embedMode;
    target.embedTitle = current.embedTitle;
    target.embedColor = current.embedColor;
    target.slots = cloneSlots(current.slots);
    syncAll();
    showToast(`Updated preset "${target.name}"`);
  });

  document.addEventListener('rename-preset-request', async (e) => {
    const target = customPresets.find(p => p.id === e.detail.id);
    if (!target) return;
    const name = await saveModal.open(target.name);
    if (!name) return;
    target.name = name;
    templateSystem.setPresets(customPresets, target.id);
    syncAll();
    showToast(`Renamed preset to "${name}"`);
  });

  document.addEventListener('delete-preset-request', async (e) => {
    const target = customPresets.find(p => p.id === e.detail.id);
    if (!target) return;
    const ok = await confirmModal.open('Delete Preset', `Delete custom preset "${target.name}"?`);
    if (!ok) return;
    customPresets = customPresets.filter(p => p.id !== target.id);
    const next = DEFAULT_PRESETS[0];
    templateSystem.setPresets(customPresets, next.id);
    templateSystem.applyData(next);
    timestampManager.globalFormat = next.globalFormat || 'f';
    timestampManager.setSlots(cloneSlots(next.slots));
    syncAll();
    showToast('Preset deleted');
  });

  document.addEventListener('export-presets-request', () => {
    const blob = new Blob([JSON.stringify(customPresets, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'discord-event-presets.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.addEventListener('import-presets-request', () => importInput?.click());

  importInput?.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    try {
      const imported = JSON.parse(await file.text());
      if (!Array.isArray(imported)) throw new Error('Invalid format');
      customPresets = [...customPresets, ...imported];
      templateSystem.setPresets(customPresets, templateSystem.state.selectedPresetId);
      syncAll();
      showToast(`Imported ${imported.length} preset(s)`);
    } catch {
      showToast('Failed to import presets JSON', true);
    } finally {
      importInput.value = '';
    }
  });

  document.addEventListener('send-discord', async (e) => {
    const singleTarget = e.detail?.target;
    const targets = singleTarget ? [singleTarget] : webhookInput.webhooks;
    if (!targets.length) {
      showToast('Please enter at least one Discord webhook URL.', true);
      return;
    }
    livePreview.setSending(true);
    try {
      const state = getCurrentState();
      const editUrl = targets.some(t => t.includeTemplateLink)
        ? await buildTemplateEditUrl(state)
        : '';
      for (const target of targets) {
        const targetState = target.includeTemplateLink
          ? { ...state, editUrl }
          : state;
        const payload = buildWebhookPayload(targetState);
        await postWebhookPayload(target.url, payload);
      }
      const label = singleTarget ? (singleTarget.name || 'webhook') : `${targets.length} webhook(s)`;
      showToast(`Message sent to ${label}!`);
    } catch (err) {
      showToast(`Failed to send: ${err.message}`, true);
    } finally {
      livePreview.setSending(false);
    }
  });
}

init();
