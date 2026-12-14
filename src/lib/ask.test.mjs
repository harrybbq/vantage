// node src/lib/ask.test.mjs
import assert from 'node:assert/strict';
import { ask, setAskHost } from './ask.js';

let n = 0;
const t = async (name, fn) => { await fn(); n += 1; };
const seen = [];
globalThis.window = { confirm: msg => { seen.push(msg); return true; } };
globalThis.document = { documentElement: { dataset: { design: 'classic' } } };

await t('classic: the browser box, with classic’s own words', async () => {
  const yes = await ask({ title: 'Delete this reward?', body: 'This can’t be undone.', classic: 'Delete this item? This cannot be undone.' });
  assert.equal(yes, true);
  assert.equal(seen.pop(), 'Delete this item? This cannot be undone.');
  await ask({ title: 'Remove Maya from your friends?' });
  assert.equal(seen.pop(), 'Remove Maya from your friends?');
});

await t('classic stays the browser box even with a host mounted', async () => {
  const off = setAskHost(() => { throw new Error('should not be asked'); });
  await ask({ title: 'Leave the group?' });
  assert.equal(seen.pop(), 'Leave the group?');
  off();
});

await t('new design: the host answers, and the browser box is never shown', async () => {
  document.documentElement.dataset.design = 'console';
  const off = setAskHost(opts => opts.title === 'Block Maya?');
  assert.equal(await ask({ title: 'Block Maya?', danger: true }), true);
  assert.equal(await ask({ title: 'Something else?' }), false);
  assert.equal(seen.length, 0);
  off();
});

await t('a host that fails answers no; without a host it falls back', async () => {
  const off = setAskHost(() => Promise.reject(new Error('gone')));
  assert.equal(await ask('Delete?'), false);
  off();
  assert.equal(await ask('Delete?'), true);
  assert.equal(seen.pop(), 'Delete?');
});

console.log(`ask: ${n} tests passed`);
