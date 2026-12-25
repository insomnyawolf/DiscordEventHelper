import { load } from './define.js';

// Every component folder under components/. They register in this order: webhook-input fills webhook-rows as it sets itself up.
const COMPONENTS = [
  'avatar-badge',
  'webhook-row',
  'tag-editor',
  'webhook-input',
  'live-preview',
  'confirm-modal',
  'about-modal',
  'toast-stack',
  'save-template',
  'navigation-bar',
  'preset-picker',
  'timezone-picker',
  'timestamp-manager',
  'timestamp-manager-item',
  'slot-timeline',
  'embed-item',
  'message-attachments',
  'message-editor',
  'preset-editor',
];

/** Settles once every component is registered (or has failed and said why in the console). */
export const componentsReady = load(COMPONENTS);
