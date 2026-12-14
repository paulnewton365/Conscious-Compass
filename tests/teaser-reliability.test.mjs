// v5.6.2: purpose over time and the AI accuracy check kept failing on teasers.
// The archive lookup now falls back to the CDX index and to the newest archived
// copy when the live site will not open; the accuracy check retries once and
// matches quotes without regard to quotation marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closestCapture, wayback } from '../api/outside-in.js';
import { runTimeline } from '../src/lib/outsideInClient.js';
import { runAccuracy, teaserAccuracy, normalizeAccuracy } from '../src/lib/aiAccuracy.js';

const res = (status, text) => ({ status, ok: status >= 200 && status < 300, text: async () => text, headers: { get: () => '' } });
const PAGE = (words) => `<html><body><h1>${words}</h1><p>${'We build clean energy for factories. '.repeat(40)}</p></body></html>`;

test('closest capture: the availability API first, then the CDX index before, then after', async () => {
  const seen = [];
  const f = async (u) => {
    seen.push(u);
    if (u.includes('/wayback/available')) return res(200, '{"archived_snapshots":{}}');
    if (u.includes('limit=-1')) return res(200, '[]');
    return res(200, '[["timestamp"],["20240105120000"]]');
  };
  assert.equal(await closestCapture('https://acme.com', '20231214000000', { fetchImpl: f }), '20240105120000');
  assert.ok(seen.some(u => u.includes('cdx/search/cdx') && u.includes('to=20231214000000')));
  assert.ok(seen.some(u => u.includes('from=20231214000000')));
  const ok = async (u) => (u.includes('/wayback/available') ? res(200, '{"archived_snapshots":{"closest":{"available":true,"timestamp":"20231201000000"}}}') : res(500, ''));
  assert.equal(await closestCapture('https://acme.com', '20231214000000', { fetchImpl: ok }), '20231201000000');
});

test('a live site that will not open falls back to its newest archived copy', async () => {
  const f = async (u) => {
    if (u === 'https://acme.com') return res(403, 'Forbidden');
    if (u.includes('/wayback/available')) return res(200, '{"archived_snapshots":{}}');
    if (u.includes('cdx/search/cdx')) return res(200, u.includes('to=2026') ? '[["timestamp"],["20261120000000"]]' : '[["timestamp"],["20231111000000"]]');
    if (u.includes('web.archive.org/web/')) return res(200, PAGE(u.includes('2026') ? 'Now' : 'Then'));
    return res(404, '');
  };
  const wb = await wayback('https://acme.com', { years: [3, 0], fetchImpl: f, now: new Date('2026-12-14T00:00:00Z') });
  assert.equal(wb.points.filter(p => p.text).length, 2);
  const today = wb.points.find(p => p.label === 'Today');
  assert.equal(today.date, '2026-11-20');
  assert.match(today.archived, /^https:\/\/web\.archive\.org\/web\/20261120000000\//);
  assert.match(wb.notes.join(' '), /live site did not open \(403\)/);
});

test('the timeline gives the reason when there is nothing to read, and retries an unusable reading', async () => {
  const post = (body) => async () => ({ ok: true, status: 200, json: async () => body });
  const none = await runTimeline({ brand: 'A', url: 'https://a.com', years: [3, 0] }, { callClaude: async () => '{}', fetchImpl: post({ points: [{ label: 'Today', text: '' }], notes: ['The live site did not open (403) and has no recent archived copy.'] }) });
  assert.match(none.error, /^Nothing to compare\. The live site did not open \(403\)/);
  let calls = 0;
  const pts = { points: [{ label: '3 years ago', date: '2023-12-01', text: 'HOMEPAGE x' }, { label: 'Today', date: '2026-12-14', text: 'HOMEPAGE y' }], url: 'https://a.com', notes: [] };
  const t = await runTimeline({ brand: 'A', url: 'https://a.com', years: [3, 0] }, { callClaude: async () => (++calls === 1 ? 'not json' : '{"points":[{"label":"Today","purpose":"p"}],"stability":"steady","summary":"s","changes":[]}'), fetchImpl: post(pts) });
  assert.equal(calls, 2);
  assert.equal(t.stability, 'steady');
});

const SITE = 'Acme Heat builds industrial heat pumps for food and beverage plants. '.repeat(5);
const ANSWERS = { claude: 'Acme Heat is a "residential" solar installer based in Boston, according to several directories and reviews online.' };

test('accuracy: a quote in single quotes still matches the double-quoted source', () => {
  const raw = JSON.stringify({ errors: [{ engines: ['claude'], kind: 'wrong', severity: 'high', claim: 'c', engineQuote: "is a 'residential' solar installer", siteQuote: 'builds industrial heat pumps', fix: 'f' }], omissions: [], summary: 's' });
  assert.equal(normalizeAccuracy(raw, { answers: ANSWERS, siteText: SITE }).errors.length, 1);
});

test('accuracy: one retry after an unreadable answer or a failed call, then a clear reason', async () => {
  let n = 0;
  const good = JSON.stringify({ errors: [], omissions: [], summary: 'Accurate.' });
  const a = await runAccuracy({ brand: 'A', url: 'u', answers: ANSWERS, siteText: SITE }, { callClaude: async () => (++n === 1 ? '{"errors": [ broken' : good) });
  assert.equal(n, 2);
  assert.equal(a.summary, 'Accurate.');
  n = 0;
  const b = await runAccuracy({ brand: 'A', url: 'u', answers: ANSWERS, siteText: SITE }, { callClaude: async () => { n++; throw new Error('API error: 529'); } });
  assert.equal(n, 2);
  assert.equal(b.error, 'Claude could not complete the check: API error: 529. Try again.');
  const t = await teaserAccuracy({ brandName: 'A', websiteUrl: 'u' }, { answers: {}, siteText: SITE, callClaude: async () => good });
  assert.equal(t.error, "Neither Claude's read nor ChatGPT's answer came back, so there was nothing to check.");
});

test('v5.6.3: a quote that carries a line break into the JSON is still read', async () => {
  const { readJsonLoose } = await import('../src/lib/outsideIn.js');
  const raw = '{"errors":[{"engines":["claude"],"kind":"wrong","severity":"high","claim":"c","engineQuote":"is a residential\nsolar installer","siteQuote":"builds industrial\theat pumps","fix":"f"}],"omissions":[],"summary":"s"}';
  assert.throws(() => JSON.parse(raw));
  assert.equal(readJsonLoose(raw).errors.length, 1);
  assert.equal(normalizeAccuracy(raw, { answers: ANSWERS, siteText: SITE }).errors.length, 1);
});

test('v5.6.4: when the archive and the site refuse our server, Jina reads both', async () => {
  const seen = [];
  const f = async (u, o) => {
    seen.push({ u, auth: o?.headers?.Authorization });
    if (u.startsWith('https://r.jina.ai/https://web.archive.org/web/')) return res(200, `Title: Acme\nURL Source: x\n\n${'Then we made boilers for homes. '.repeat(20)}`);
    if (u.startsWith('https://r.jina.ai/')) return res(200, `${'Now we make industrial heat pumps. '.repeat(20)}`);
    return res(403, 'Forbidden');
  };
  const wb = await wayback('https://acme.com', { years: [3, 0], fetchImpl: f, now: new Date('2026-12-14T00:00:00Z'), jinaKey: 'jk' });
  const [then, today] = wb.points;
  assert.match(then.text, /^HOMEPAGE\nThen we made boilers/);
  assert.ok(!/URL Source/.test(then.text));
  assert.equal(then.date, '2023-12-14');
  assert.match(today.text, /industrial heat pumps/);
  assert.ok(seen.filter(x => x.u.startsWith('https://r.jina.ai/')).every(x => x.auth === 'Bearer jk'));
  assert.match(wb.notes.join(' '), /so Jina read it/);
  const none = await wayback('https://acme.com', { years: [3, 0], fetchImpl: async () => res(403, ''), now: new Date('2026-12-14T00:00:00Z'), jinaKey: '' });
  assert.ok(none.points.every(p => !p.text));
});
