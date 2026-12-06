// v5.1.0 usability sweep: Setup's structured context, step guides, plain
// names, and tagged automated rows.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://compass.test/', pretendToBeVisual: true });
globalThis.window = dom.window;
for (const k of Object.getOwnPropertyNames(dom.window)) {
  if (k in globalThis) continue;
  try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch { /* read-only */ }
}
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.fetch = window.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });

let React, client, act, App;
before(async () => {
  React = (await import('react')).default;
  client = await import('react-dom/client');
  act = React.act;
  App = await import('./.build/app.bundle.mjs');
});
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

async function mountSetup(initial) {
  let project = initial;
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = client.createRoot(el);
  const render = () => root.render(React.createElement(App.SetupPage, { project, setProject: (p) => { project = p; render(); }, onNext() {}, onBack() {} }));
  await act(async () => render());
  return { el, get: () => project, root };
}
const type = async (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  const tSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
  await act(async () => { (input.tagName === 'TEXTAREA' ? tSetter : setter).call(input, value); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
};

test('Setup: competitors, audiences, goal and markets have fields, kept as the labelled lines the checks read', async () => {
  const m = await mountSetup({ brandName: 'Q', websiteUrl: 'https://q.com', assessorContext: 'Key competitors: Fervo, Eavor\nWe want to reposition for utilities.' });
  const comp = m.el.querySelector('#ctx-competitors');
  const rest = m.el.querySelector('#ctx-ambition');
  assert.equal(comp.value, 'Fervo, Eavor');
  assert.equal(rest.value, 'We want to reposition for utilities.', 'the labelled line is not repeated in the free text');
  await type(m.el.querySelector('#ctx-audiences'), 'utilities, investors');
  assert.equal(m.get().assessorContext, 'Key competitors: Fervo, Eavor\nPrimary audiences: utilities, investors\nWe want to reposition for utilities.');
  await type(m.el.querySelector('#ctx-ambition'), 'Launching in Europe.');
  assert.equal(m.get().assessorContext, 'Key competitors: Fervo, Eavor\nPrimary audiences: utilities, investors\nLaunching in Europe.');
  await type(m.el.querySelector('#ctx-competitors'), '');
  assert.equal(m.get().assessorContext, 'Primary audiences: utilities, investors\nLaunching in Europe.');
  assert.ok(m.el.textContent.includes('Step 1 of 6'));
  await act(async () => m.root.unmount());
});

test('every assessment step opens with how it works; automated rows say whether they are required', () => {
  assert.equal((app.match(/guide=\{\{ steps: \[/g) || []).length, 4);
  for (const k of ['Required', 'Optional', 'Recommended']) assert.match(app, new RegExp(`dc-row-tag is-${k.toLowerCase()}">${k}<`));
  assert.ok(!app.includes("'Health check only'"));
  assert.ok(!app.includes('title="Beyond the main four"'));
  assert.match(app, /\{ label: 'Trademark search', done: !!inputs\.wipoContent \}/);
  assert.match(app, /\['saved', 'Assessments', onSavedAssessments\]/);
});
