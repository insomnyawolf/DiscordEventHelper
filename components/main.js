import { load } from './define.js';



// Parents use these while they initialise (webhook-input creates rows, template-system reads its
// editor), so the child elements must exist first
await load('webhook-row', 'tag-editor');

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