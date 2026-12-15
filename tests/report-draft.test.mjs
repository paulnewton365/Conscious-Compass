// v5.8.0: the report draft, a nine-page synthesized client report in the
// Antenna magazine template, written from the finished full assessment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { draftPrompt, normalizeDraft, draftHtml, radarSvg, DRAFT_PAGES } from '../src/lib/reportDraft.js';
import { ATTRIBUTES } from '../src/data/rubric.js';

const scores = Object.fromEntries(ATTRIBUTES.map((a, i) => [a.id, { score: 40 + i * 4, findings: `FINDING_${a.id}`, actions: `ACTION_${a.id}` }]));
const input = {
  brandName: 'Acme <Heat>', websiteUrl: 'https://acme.com', overall: 57, stage: 'Differentiating', scores,
  lenses: [{ name: 'Reputation', score: 54 }, { name: 'Trust', score: 61 }, { name: 'Relevance', score: 49 }, { name: 'Authenticity', score: 63 }],
  benchmark: { avg: 48, label: 'Sector average', count: 22 }, headline: 'REPORT_HEADLINE', conclusion: 'REPORT_CONCLUSION',
  readouts: { website: 'WEBSITE_READOUT' }, outsideText: 'OUTSIDE_TEXT',
  outsideIn: { readiness: { score: 68, crawlers: [], items: [{ label: 'READY_ITEM', status: 'fail', detail: 'd' }] } },
  recommendations: [{ title: 'REC_TITLE', description: 'REC_DESC', impact: 'REC_IMPACT' }],
};

test('the prompt carries the whole assessment and asks for a fixed shape', () => {
  const p = draftPrompt(input);
  ['REPORT_HEADLINE', 'REPORT_CONCLUSION', 'FINDING_AWAKE', 'ACTION_COGENT', 'WEBSITE_READOUT', 'OUTSIDE_TEXT', 'REC_TITLE', 'Sector average 48'].forEach(x => assert.ok(p.includes(x), x));
  assert.match(p, /No em dashes or en dashes/);
  assert.match(p, /Exactly 3 strengths, 3 priorities and 4 recommendations/);
});

test('the draft is clipped to its slots, and falls back to the report when Claude gives nothing', () => {
  const long = 'word '.repeat(300);
  const d = normalizeDraft(JSON.stringify({ headline: long, summary: 'A — dash.', attributes: { AWAKE: long }, recommendations: [{ title: 'Fix search', attributes: ['cogent', 'Nonsense'], text: 'Do it.' }] }), input);
  assert.ok(d.headline.length <= 133);
  assert.ok(!/[—–]/.test(d.summary));
  assert.ok(d.attributes.AWAKE.length <= 123);
  assert.deepEqual(d.recommendations[0].attributes, ['Cogent']);
  const empty = normalizeDraft('not json', input);
  assert.equal(empty.headline, 'REPORT_HEADLINE');
  assert.equal(empty.attributes.COGENT, 'FINDING_COGENT');
  assert.equal(empty.strengths.length, 3);
  assert.equal(empty.priorities.length, 3);
  assert.equal(empty.recommendations[0].title, 'REC_TITLE');
});

test('the document: nine Letter pages, escaped, editable, no red, its assets shipped', () => {
  const html = draftHtml({ input, draft: normalizeDraft('{}', input), origin: 'https://compass.test', assessor: 'An Assessor', date: new Date('2026-12-15') });
  assert.equal((html.match(/<section class="pg"/g) || []).length, DRAFT_PAGES);
  assert.equal(DRAFT_PAGES, 9);
  assert.ok(html.includes('Acme &lt;Heat&gt;') && !html.includes('Acme <Heat>'));
  assert.match(html, /@page\{size:8\.5in 11in;margin:0\}/);
  assert.ok((html.match(/contenteditable="true"/g) || []).length > 20);
  assert.ok(html.includes('READY_ITEM'), 'outside tiles drawn from the data');
  assert.ok(html.includes('We can work right across the marketing mix.'));
  assert.ok(html.includes('How you show up means something.'));
  assert.ok(html.includes('Prepared for Acme &lt;Heat&gt; by An Assessor'));
  assert.ok(!/C23B22|D9442A|#E53935|#FF0000/i.test(html), 'no red');
  assert.ok(!/[—–]/.test(html));
  for (const f of [...html.matchAll(/https:\/\/compass\.test\/report-draft\/([\w.-]+)/g)].map(m => m[1])) {
    assert.ok(existsSync(new URL(`../public/report-draft/${f}`, import.meta.url)), f);
  }
});

test('the radar draws all eight attributes', () => {
  const svg = radarSvg(scores, { dark: false });
  ATTRIBUTES.forEach(a => assert.ok(svg.includes(`>${a.name}</tspan>`), a.name));
  assert.equal((svg.match(/<circle /g) || []).length, 8);
});

test('the report page offers the draft next to the Word document', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('data-field="report-draft"'));
  assert.ok(app.includes("const win = window.open('', '_blank');"), 'the tab opens on the click');
  assert.ok(app.includes('draftHtml({ input, draft, origin: window.location.origin'));
});
