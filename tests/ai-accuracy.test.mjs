// v5.6.0: the AI accuracy check (engines against the website) and the related
// searches around the brand and its category (Google Trends via SerpApi).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accuracyPrompt, normalizeAccuracy, runAccuracy, teaserAccuracy, accuracyText, accuracyPromptBlock, clientAiAccuracy, engineList } from '../src/lib/aiAccuracy.js';
import { shapeRelated, relatedLines, trendsPromptBlock, trendsText, clientMarketSignals, cleanCategoryTerm } from '../src/lib/marketSignals.js';
import { runShareOfSearch, teaserShareOfSearch } from '../src/lib/marketSignalsClient.js';
import { relatedQueries } from '../api/outside-in.js';
import { EXTRA_TEASER_SOURCES } from '../src/lib/teaser.js';

const SITE = 'Acme Heat builds industrial heat pumps for food and beverage plants. Founded in 2019 and based in Denver, Colorado. Our CEO is Maria Lopez. We are a certified B Corp. '.repeat(3);
const ANSWERS = {
  chatgpt: '[Asked automatically through the OpenAI API, 2026-12-07]\nAcme Heat is a residential solar installer based in Boston. It was founded in 2015 and is led by John Smith.\n\nSources:\n- https://x.com',
  perplexity: 'Acme Heat makes industrial heat pumps. It is a residential solar installer according to some directories, and is led by John Smith.',
  gemini: '',
};
const RAW = JSON.stringify({
  errors: [
    { engines: ['chatgpt', 'perplexity'], kind: 'wrong', severity: 'high', claim: 'Says it installs home solar.', engineQuote: 'Acme Heat is a residential solar installer', siteQuote: 'builds industrial heat pumps for food and beverage plants', fix: 'Lead the homepage and listings with industrial heat pumps.' },
    { engines: ['chatgpt'], kind: 'outdated', severity: 'medium', claim: 'Names a former CEO.', engineQuote: 'led by John Smith', siteQuote: 'Our CEO is Maria Lopez', fix: 'Publish a leadership page.' },
    { engines: ['chatgpt'], kind: 'wrong', severity: 'low', claim: 'Wrong founding year.', engineQuote: 'founded in 2015', siteQuote: 'Founded in 2019', fix: 'State the year on the about page.' },
    { engines: ['chatgpt'], kind: 'wrong', severity: 'high', claim: 'Invented quote.', engineQuote: 'Acme Heat went bankrupt', siteQuote: 'Founded in 2019', fix: 'x' },
    { engines: ['chatgpt'], kind: 'wrong', severity: 'high', claim: 'Site quote invented.', engineQuote: 'based in Boston', siteQuote: 'headquartered in Chicago', fix: 'x' },
    { engines: ['claude'], kind: 'wrong', severity: 'high', claim: 'Engine not checked.', engineQuote: 'based in Boston', siteQuote: 'based in Denver', fix: 'x' },
  ],
  omissions: [{ fact: 'It is a certified B Corp.', siteQuote: 'We are a certified B Corp' }, { fact: 'Made up.', siteQuote: 'Winner of every award' }],
  summary: 'The engines confuse the brand with a solar installer.',
});

test('the prompt names each engine with its answer, without the stamp or source list, and the website', () => {
  const p = accuracyPrompt({ brand: 'Acme Heat', url: 'https://acme.com', answers: { chatgpt: ANSWERS.chatgpt, gemini: '' }, siteText: SITE });
  assert.match(p, /=== ChatGPT \(id: chatgpt\) ===\nAcme Heat is a residential solar installer/);
  assert.ok(!p.includes('Asked automatically') && !p.includes('https://x.com'));
  assert.ok(!p.includes('Gemini'), 'an empty answer is left out');
  assert.match(p, /If the website does not mention a fact, it is not an error/);
  assert.match(p, /=== WEBSITE TEXT ===\nAcme Heat builds/);
});

test('only errors quoted from a named engine and settled by the website are kept; worst first', () => {
  const a = normalizeAccuracy(RAW, { answers: ANSWERS, siteText: SITE });
  assert.deepEqual(a.errors.map(e => e.claim), ['Says it installs home solar.', 'Names a former CEO.', 'Wrong founding year.']);
  assert.deepEqual(a.errors[0].engines, ['chatgpt', 'perplexity'], 'every engine that shares the error is kept');
  assert.deepEqual(a.counts, { high: 1, medium: 1, low: 1 });
  assert.deepEqual(a.byEngine, { chatgpt: 3, perplexity: 1 });
  assert.deepEqual(a.checked, ['chatgpt', 'perplexity']);
  assert.deepEqual(a.omissions.map(o => o.fact), ['It is a certified B Corp.']);
  assert.equal(normalizeAccuracy('not json', { answers: ANSWERS, siteText: SITE }), null);
});

test('the runner needs an answer and website text, and stamps the run', async () => {
  assert.match((await runAccuracy({ brand: 'A', url: 'u', answers: {}, siteText: SITE }, { callClaude: async () => RAW })).error, /no AI engine answers/);
  assert.match((await runAccuracy({ brand: 'A', url: 'u', answers: ANSWERS, siteText: '' }, { callClaude: async () => RAW })).error, /Read the site/);
  const a = await runAccuracy({ brand: 'A', url: 'u', answers: ANSWERS, siteText: SITE }, { callClaude: async () => RAW });
  assert.equal(a.errors.length, 3);
  assert.ok(a.checkedAt);
  const t = await teaserAccuracy({ brandName: 'A', websiteUrl: 'u' }, { answers: ANSWERS, siteText: SITE, callClaude: async () => RAW });
  assert.equal(t.status, 'ok');
  assert.equal((await teaserAccuracy({ brandName: 'A', websiteUrl: 'u' }, { answers: {}, siteText: SITE, callClaude: async () => RAW })).status, 'failed');
});

test('texts: the record, the scoring block, and what the client may see', () => {
  const a = normalizeAccuracy(RAW, { answers: ANSWERS, siteText: SITE });
  assert.equal(engineList(['chatgpt', 'perplexity', 'grok']), 'ChatGPT, Perplexity and Grok');
  const text = accuracyText(a, { ranAt: '2026-12-07T10:00:00Z' });
  assert.match(text, /^\[AI accuracy check \(Claude compared the answers of ChatGPT and Perplexity with the website text, run 2026-12-07\)\.\]/);
  assert.match(text, /- WRONG, ChatGPT and Perplexity: Says it installs home solar\./);
  assert.ok(!/[—–]/.test(text));
  const block = accuracyPromptBlock(a);
  assert.match(block, /^AI ACCURACY/);
  assert.match(block, /do not mark REFLECTIVE or INTENTIONAL down for them/);
  assert.match(accuracyPromptBlock({ ...a, errors: [], omissions: [] }), /no errors and no central omissions found/);
  const c = clientAiAccuracy({ ...a, checkedAt: 'x', byEngine: { secret: 1 } });
  assert.deepEqual(Object.keys(c).sort(), ['checked', 'counts', 'errors', 'omissions', 'summary']);
  assert.deepEqual(clientMarketSignals({ accuracy: a }).aiAccuracy.errors.length, 3);
  assert.equal(clientAiAccuracy(null), null);
});

test('related searches: SerpApi related queries, rising and top, the term itself left out', async () => {
  let url = null;
  const out = await relatedQueries('acme heat', { key: 'k', geo: 'US', fetchImpl: async (u) => { url = new URL(u); return { ok: true, json: async () => ({ related_queries: { rising: [{ query: 'acme heat', value: '+50%' }], top: [] } }) }; } });
  assert.equal(url.searchParams.get('data_type'), 'RELATED_QUERIES');
  assert.equal(url.searchParams.get('geo'), 'US');
  assert.ok(out.related);
  const none = await relatedQueries('x', { key: 'k', fetchImpl: async () => ({ ok: true, json: async () => ({ error: "Google Trends hasn't returned any results for this query." }) }) });
  assert.deepEqual(none.related, { top: [], rising: [] });
  assert.equal((await relatedQueries('x', { key: '' })).notConfigured, true);
  const r = shapeRelated({ rising: [{ query: 'Acme Heat', value: '+90%', extracted_value: 90 }, { query: 'acme heat jobs', value: 'Breakout', extracted_value: 9000 }, { query: 'acme heat price', value: '+250%', extracted_value: 250 }], top: [{ query: 'acme heat reviews', extracted_value: 100 }, { query: 'acme heat jobs', extracted_value: 40 }] }, 'acme heat');
  assert.deepEqual(r.rising, [{ query: 'acme heat jobs', growth: 'Breakout' }, { query: 'acme heat price', growth: '+250%' }]);
  assert.deepEqual(r.top, [{ query: 'acme heat reviews', interest: 100 }], 'a query already listed is not repeated');
  assert.equal(cleanCategoryTerm('"Industrial heat pumps."\nMore'), 'industrial heat pumps');
  assert.equal(cleanCategoryTerm(''), '');
});

test('share of search reads related searches in the same run; their failure does not sink it', async () => {
  const calls = [];
  const fetchImpl = async (u, o) => {
    const b = JSON.parse(o.body); calls.push(b);
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (b.check === 'trends') return ok({ body: { interest_over_time: { timeline_data: [{ timestamp: '1700000000', values: [{ query: 'Acme', extracted_value: 10 }, { query: 'Rival', extracted_value: 30 }] }, { timestamp: '1702600000', values: [{ query: 'Acme', extracted_value: 20 }, { query: 'Rival', extracted_value: 30 }] }] } } });
    if (b.check === 'trendsRelated') return ok({ results: [{ term: 'Acme', related: { rising: [{ query: 'acme price', value: '+120%', extracted_value: 120 }], top: [] } }, { term: 'heat pumps', related: { rising: [], top: [{ query: 'heat pump grants', extracted_value: 100 }] } }] });
    return ok({});
  };
  const t = await runShareOfSearch({ brand: 'Acme', competitors: ['Rival'], category: 'heat pumps' }, fetchImpl);
  assert.deepEqual(calls.find(c => c.check === 'trendsRelated').terms, ['Acme', 'heat pumps']);
  assert.equal(t.related.brand.rising[0].query, 'acme price');
  assert.equal(t.related.category.top[0].query, 'heat pump grants');
  assert.match(trendsText(t), /Rising searches with "Acme": acme price \(\+120%\)\./);
  assert.match(trendsPromptBlock(t), /WHAT PEOPLE SEARCH/);
  assert.equal(relatedLines(null).length, 0);
  const shown = clientMarketSignals({ trends: t }).shareOfSearch.related;
  assert.deepEqual(shown.category.top, [{ query: 'heat pump grants' }]);
  const failing = async (u, o) => (JSON.parse(o.body).check === 'trendsRelated' ? { ok: false, status: 502, json: async () => ({ error: 'slow' }) } : fetchImpl(u, o));
  const t2 = await runShareOfSearch({ brand: 'Acme', competitors: ['Rival'], category: 'heat pumps' }, failing);
  assert.ok(t2.brands && !t2.related);
  assert.ok(!/WHAT PEOPLE SEARCH/.test(trendsPromptBlock(t2)));
});

test('the teaser asks Claude once for competitors and the category phrase', async () => {
  let asked = 0; let rel = null;
  const fetchImpl = async (u, o) => {
    const b = JSON.parse(o.body);
    if (b.check === 'trendsRelated') rel = b.terms;
    return { ok: true, status: 200, json: async () => (b.check === 'trends' ? { body: { interest_over_time: { timeline_data: [{ timestamp: '1700000000', values: b.terms.map(q => ({ query: q, extracted_value: 5 })) }] } } } : { results: [] }) };
  };
  const out = await teaserShareOfSearch({ brandName: 'Acme', websiteUrl: 'https://acme.com' }, { callClaude: async () => { asked++; return '{"competitors":["A","B"],"category":"heat pumps"}'; }, fetchImpl });
  assert.equal(asked, 1);
  assert.equal(out.status, 'ok');
  assert.deepEqual(out.brands.map(b => b.term), ['Acme', 'A', 'B']);
  assert.deepEqual(rel, ['Acme', 'heat pumps']);
});

test('the app: the AI step check, scoring, the report panel, the teaser and related searches', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('data-field="acc-run"'));
  assert.ok(app.includes("websiteText={assessments.website?.websiteContent || ''}"));
  assert.ok(app.includes('if (ai?.aiAccuracy) parts.push(accuracyPromptBlock(ai.aiAccuracy));'));
  assert.ok(app.includes('{data.aiAccuracy && <AccuracyPanel a={data.aiAccuracy} compact={compact} />}'));
  assert.ok(app.includes('accuracy: a.aiReputation?.aiAccuracy || null'));
  assert.ok(app.includes('runAccuracy: (inp, args) => teaserAccuracy('));
  assert.ok(app.includes('<RelatedSearches related={t.related} />'));
  assert.ok(EXTRA_TEASER_SOURCES.some(s => s.id === 'aiAccuracy'));
});
