import { load } from './define.js';



// webhook-input creates rows while it initialises, so the row element must exist first
await load('webhook-row');

await load([
  'webhook-input',
  'live-preview',
  'confirm-modal',
  'save-template',
  'navigation-bar',
  'timestamp-manager',
  'timestamp-manager-item',
  'template-system',
  // 'my-modal',
  // 'my-badge',
]
);