// v5.2.0: Claude, Perplexity and Grok answer the AI reputation research
// prompt through their APIs; v5.5.0 adds ChatGPT (tests/chatgpt.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { research } from '../api/outside-in.js';

const ok = (o) => ({ ok: true, status: 200, json: async () => o });

test('Perplexity: the research prompt goes to the Agent API; paragraphs and sources are kept', async () => {
  let sent = null;
  const out = await research('perplexity', 'Research Acme.', { env: { PERPLEXITY_API_KEY: 'k' }, fetchImpl: async (u, o) => { sent = { u, body: JSON.parse(o.body) }; return ok({ output_text: 'Para one.\n\nPara two.', output: [{ type: 'search_results', results: [{ url: 'https://a.com' }, { url: 'https://a.com' }] }] }); } });
  assert.equal(sent.u, 'https://api.perplexity.ai/v1/agent');
  assert.equal(sent.body.preset, 'low');
  assert.equal(sent.body.input, 'Research Acme.');
  assert.match(out.text, /Para one\.\n\nPara two\./);
  assert.match(out.text, /Sources:\n- https:\/\/a\.com$/);
  assert.deepEqual(out.links, ['https://a.com']);
});

test('Grok: web and X search; errors and missing keys are reported', async () => {
  let sent = null;
  const out = await research('grok', 'Research Acme.', { env: { XAI_API_KEY: 'x' }, fetchImpl: async (u, o) => { sent = JSON.parse(o.body); return ok({ output_text: 'Answer', citations: ['https://b.com'] }); } });
  assert.deepEqual(sent.tools.map(t => t.type), ['web_search', 'x_search']);
  assert.match(out.text, /^Answer\n\nSources:\n- https:\/\/b\.com$/);
  assert.equal((await research('grok', 'x', { env: {} })).notConfigured, true);
  assert.equal((await research('perplexity', 'x', { env: { PERPLEXITY_API_KEY: 'k' }, fetchImpl: async () => ok({ output_text: '' }) })).error, 'Perplexity returned an empty answer.');
  const rl = await research('perplexity', 'x', { env: { PERPLEXITY_API_KEY: 'k' }, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }) });
  assert.equal(rl.rateLimited, true);
  assert.equal((await research('copilot', 'x', { env: {} })).error, 'Unknown engine.');
});

test('the AI reputation step asks four automatically (v5.5.0: ChatGPT too) and keeps Gemini and Copilot as pastes', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /const AUTO_ENGINES = \['claude', 'chatgpt', 'perplexity', 'grok'\];/);
  assert.match(app, /data-field="ask-engines"/);
  assert.match(app, /check: 'research', engine: key, prompt: aiPerceptionPrompt/);
  assert.match(app, /callClaude\(aiPerceptionPrompt, apiKey, null, \[\], 0, false, 6000, \{ webSearch: true, searchUses: 8 \}\)/);
  assert.match(app, /Replace the \$\{engine\.name\} answer already here\?/);
});
