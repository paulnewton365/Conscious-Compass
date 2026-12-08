// v5.5.0: ChatGPT through the OpenAI Responses API with web search. It answers
// the AI reputation prompt automatically, joins category visibility, and the
// teaser asks it what it tells a buyer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { research, answer, askOpenAI, openaiText, OPENAI_MODELS } from '../api/outside-in.js';
import { CV_SOURCES, categoryPromptBlock, categoryResults } from '../src/lib/outsideIn.js';
import { chatgptBuyerPrompt, plainText, excerptOf, teaserChatGPT, chatgptPromptBlock, clientChatGPTView, chatgptViewLine } from '../src/lib/chatgptView.js';
import { EXTRA_TEASER_SOURCES, TEASER_VERSION } from '../src/lib/teaser.js';

const ok = (o) => ({ ok: true, status: 200, json: async () => o });
const reply = (text, urls = [], extra = {}) => ({
  model: 'chat-latest-2026',
  output: [
    { type: 'web_search_call', action: { sources: urls.map(url => ({ url })) } },
    { type: 'message', content: [{ type: 'output_text', text, annotations: urls.slice(0, 1).map(url => ({ type: 'url_citation', url })) }] },
  ],
  ...extra,
});

test('models: chat-latest first, then a fixed model; OPENAI_MODEL goes first when set', () => {
  assert.deepEqual(OPENAI_MODELS({}), ['chat-latest', 'gpt-6.2-astra']);
  assert.deepEqual(OPENAI_MODELS({ OPENAI_MODEL: 'gpt-x' }), ['gpt-x', 'chat-latest', 'gpt-6.2-astra']);
});

test('the reply: text from the message, links from citations and search sources, once each', () => {
  const out = openaiText(reply('Acme makes heat pumps.', ['https://a.com', 'https://b.com']));
  assert.equal(out.text, 'Acme makes heat pumps.');
  assert.deepEqual(out.links, ['https://a.com', 'https://b.com']);
});

test('the request: Responses API, web search on, sources included, the key on the server', async () => {
  let sent = null;
  const out = await askOpenAI('Who is Acme?', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async (u, o) => { sent = { u, o, body: JSON.parse(o.body) }; return ok(reply('Answer.', ['https://a.com'])); } });
  assert.equal(sent.u, 'https://api.openai.com/v1/responses');
  assert.equal(sent.o.headers.Authorization, 'Bearer k');
  assert.equal(sent.body.model, 'chat-latest');
  assert.deepEqual(sent.body.tools, [{ type: 'web_search' }]);
  assert.deepEqual(sent.body.include, ['web_search_call.action.sources']);
  assert.equal(out.model, 'chat-latest-2026');
});

test('a refused model falls through to the next; other errors stop at once', async () => {
  const tried = [];
  const out = await askOpenAI('x', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async (u, o) => {
    const m = JSON.parse(o.body).model; tried.push(m);
    return m === 'chat-latest' ? { ok: false, status: 400, json: async () => ({ error: { message: 'The model chat-latest does not support tools' } }) } : ok(reply('Fine.'));
  } });
  assert.deepEqual(tried, ['chat-latest', 'gpt-6.2-astra']);
  assert.equal(out.text, 'Fine.');
  const calls = [];
  const rl = await askOpenAI('x', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async () => { calls.push(1); return { ok: false, status: 429, json: async () => ({ error: { message: 'Rate limit' } }) }; } });
  assert.equal(rl.rateLimited, true);
  assert.equal(calls.length, 1);
  assert.equal((await askOpenAI('x', { env: {} })).notConfigured, true);
  assert.match((await askOpenAI('x', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async () => ok({ status: 'incomplete', output: [] }) })).error, /ran out of room/);
});

test('research and answer both take chatgpt', async () => {
  const r = await research('chatgpt', 'Research Acme.', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async (u, o) => { assert.equal(JSON.parse(o.body).max_tool_calls, 8); return ok(reply('Para one.\n\nPara two.', ['https://a.com'])); } });
  assert.match(r.text, /^Para one\.\n\nPara two\.\n\nSources:\n- https:\/\/a\.com$/);
  process.env.OPENAI_API_KEY = 'k';
  const real = globalThis.fetch;
  try {
    const a = await answer('chatgpt', 'Who leads geothermal?', { fetchImpl: async () => ok(reply('Fervo and Quaise.', ['https://f.com'])) });
    assert.equal(a.text, 'Fervo and Quaise.');
    assert.deepEqual(a.links, ['https://f.com']);
  } finally { delete process.env.OPENAI_API_KEY; globalThis.fetch = real; }
});

test('category visibility: ChatGPT is a source, counted and named in the prompt', () => {
  assert.ok(CV_SOURCES.some(s => s.id === 'chatgpt' && s.label === 'ChatGPT'));
  const entities = [{ id: 'brand', name: 'Quaise Energy' }, { id: 'peer0', name: 'Fervo' }];
  const results = categoryResults({ questions: ['Who leads?'], entities, cells: { '0:chatgpt': { ok: true, text: 'Quaise Energy and Fervo', links: [] }, '0:perplexity': { ok: true, text: 'Fervo', links: [] } } });
  assert.equal(results.bySource.chatgpt.brand, 1);
  const block = categoryPromptBlock({ questions: ['Who leads?'], entities, results });
  assert.match(block, /AI engines ChatGPT, Perplexity\)/);
  assert.match(block, /ChatGPT 1\/1/);
});

test('the teaser asks ChatGPT the way a buyer would, and keeps what fails out', async () => {
  assert.equal(TEASER_VERSION, '2.16');
  assert.ok(EXTRA_TEASER_SOURCES.some(s => s.id === 'chatgptView'));
  assert.match(chatgptBuyerPrompt({ brand: 'Acme', url: 'https://acme.com' }), /^I'm considering working with Acme \(https:\/\/acme\.com\)\. Search the web/);
  let sent = null;
  const v = await teaserChatGPT({ brandName: 'Acme', websiteUrl: 'https://acme.com' }, async (u, o) => { sent = JSON.parse(o.body); return ok({ text: 'Acme is well regarded.', links: ['https://a.com'], model: 'm' }); });
  assert.equal(sent.check, 'research');
  assert.equal(sent.engine, 'chatgpt');
  assert.equal(v.status, 'ok');
  assert.match(chatgptPromptBlock(v), /^WHAT CHATGPT TELLS A BUYER/);
  const off = await teaserChatGPT({ brandName: 'Acme', websiteUrl: 'x' }, async () => ({ ok: false, status: 503, json: async () => ({ notConfigured: true }) }));
  assert.deepEqual(off, { status: 'failed', error: 'OPENAI_API_KEY is not set.' });
  assert.equal(chatgptPromptBlock(off), '');
  assert.equal(clientChatGPTView(off), null);
});

test('the client sees a clean excerpt, cut at a sentence, with no links or markdown', () => {
  const text = '**Acme** makes industrial heat pumps ([acme.com](https://acme.com)). It is well regarded by utilities. ' + 'Its claims are backed by a B Corp certification. '.repeat(12) + '\n\nSources:\n- https://a.com';
  assert.equal(plainText('**Bold** and [a link](https://x.com) here'), 'Bold and a link here');
  const e = excerptOf(text);
  assert.ok(e.length <= 480 && e.endsWith('.'));
  assert.ok(!/https?:|\*|\[|Sources/.test(e));
  const c = clientChatGPTView({ status: 'ok', text, links: ['a', 'b'], askedAt: '2026-12-07T10:00:00Z', model: 'secret-model' });
  assert.deepEqual(Object.keys(c).sort(), ['askedAt', 'excerpt', 'sources']);
  assert.match(chatgptViewLine(c), /\(ChatGPT, asked 2026-12-07, citing 2 sources\.\)$/);
});

test('the app: four engines automatic, the admin check, the teaser section and the PDF', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /const AUTO_ENGINES = \['claude', 'chatgpt', 'perplexity', 'grok'\];/);
  assert.ok(app.includes('<OpenAICheck />'));
  assert.ok(app.includes('url="/api/outside-in?check=openai"'));
  assert.ok(app.includes('runChatGPT: (inp) => teaserChatGPT(inp)'));
  assert.ok(app.includes('data-field="tz-chatgpt"'));
  assert.ok(!/For ChatGPT, Gemini and Copilot/.test(app), 'ChatGPT is no longer pasted by hand');
  const pdf = readFileSync(new URL('../src/lib/teaserReport.js', import.meta.url), 'utf8');
  assert.ok(pdf.includes("chatgptView: payload.chatgptView || null"));
});
