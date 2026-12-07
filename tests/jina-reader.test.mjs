// v5.3.0: website reads use the Jina key, drop banners and images, retry in a
// full browser when a page comes back nearly empty, and keep headings for the
// website text.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import handler, { readerHeaders, checkJina } from '../api/scrape.js';
import { markdownToReadable } from '../src/lib/aboutContent.js';

const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; });

test('reader headers: the key, banners and images out, a wait, and the browser only on the retry', () => {
  const quick = readerHeaders({ linksMode: true, key: 'K' });
  assert.equal(quick.Authorization, 'Bearer K');
  assert.match(quick['X-Remove-Selector'], /cookie/);
  assert.equal(quick['X-Retain-Images'], 'none');
  assert.equal(quick['X-Timeout'], '20');
  assert.equal(quick['X-Engine'], undefined);
  const deep = readerHeaders({ browser: true, key: '' });
  assert.equal(deep['X-Engine'], 'browser');
  assert.equal(deep['X-Timeout'], '30');
  assert.equal(deep.Authorization, undefined);
});

test('readable text keeps headings and bullets, drops links and images', () => {
  const md = '# Terawatt geothermal\n\n![hero](x.png)\n\nWe drill [deeper](https://q.com).\n\n### How it works\n* Millimeter waves\n* **Superhot** rock';
  assert.equal(markdownToReadable(md), '## Terawatt geothermal\n\nWe drill deeper.\n\n### How it works\n- Millimeter waves\n- Superhot rock');
});

test('connection check: no key, a rejected key, a working key', async () => {
  assert.deepEqual(await checkJina({ key: '' }), { notConfigured: true });
  assert.match((await checkJina({ key: 'k', fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }) })).error, /rejected the key/);
  assert.equal((await checkJina({ key: 'k', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: { usage: { tokens: 12 } } }) }) })).tokens, 12);
});

const mockRes = () => { const r = { code: 0, body: null, headers: {} }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; r.end = () => r; return r; };

test('a nearly empty page is read again in a full browser, and the readable text comes back', async () => {
  process.env.SUPABASE_URL = 'https://sb.test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc';
  const calls = [];
  const page = (content) => { const body = JSON.stringify({ data: { url: 'https://q.com', title: 'Q', content, links: {} } }); return { ok: true, status: 200, text: async () => body, clone() { return { text: async () => body }; } }; };
  globalThis.fetch = async (url, opts = {}) => {
    if (String(url).startsWith('https://sb.test/auth/')) return { ok: true, status: 200, json: async () => ({ id: 'u' }), text: async () => '{}' };
    calls.push(opts.headers || {});
    return opts.headers?.['X-Engine'] === 'browser' ? page(`# Quaise\n\n${'Superhot rock geothermal energy, anywhere on Earth. '.repeat(20)}`) : page('Loading...');
  };
  const src = readFileSync(new URL('../api/scrape.js', import.meta.url), 'utf8');
  assert.match(src, /markdownToText\(content\)\.trim\(\)\.length < THIN/);
  const res = mockRes();
  await handler({ method: 'GET', query: { url: 'https://q.com', links: '1' }, headers: { authorization: 'Bearer t' } }, res);
  assert.equal(res.code, 200);
  assert.equal(calls.length, 2);
  assert.equal(calls[1]['X-Engine'], 'browser');
  assert.equal(res.body.browser, true);
  assert.match(res.body.readable, /^## Quaise/);
});

test('the website step keeps headings and the admin page checks Jina', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /\$\{pg\.readable \|\| pg\.text\}/);
  assert.match(app, /url="\/api\/scrape\?check=connection"/);
  const teaser = readFileSync(new URL('../src/lib/teaser.js', import.meta.url), 'utf8');
  assert.match(teaser, /readable: body\.readable \|\| ''/);
});
