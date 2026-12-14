import { load } from './define.js';

// Every component folder under components/. Parents use their children while they initialise
// (webhook-input creates rows, template-system reads its editor), so those are listed first.
export const COMPONENTS = [
  'webhook-row',
  'tag-editor',
  'webhook-input',
  'live-preview',
  'confirm-modal',
  'save-template',
  'navigation-bar',
  'timestamp-manager',
  'timestamp-manager-item',
  'template-system',
];

await load(COMPONENTS);
