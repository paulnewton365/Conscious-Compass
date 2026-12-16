// v5.9.0: the copy audit panel renders a full audit and the client's trimmed one.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { DIMENSIONS, normalizeAudit, clientCopyAudit } from '../src/lib/copyAudit.js';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://compass.test/' });
globalThis.window = dom.window;
for (const k of Object.getOwnPropertyNames(dom.window)) {
  if (k in globalThis) continue;
  try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch { /* read-only */ }
}
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IntersectionObserver ||= class { observe() {} unobserve() {} disconnect() {} };
globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };

let React, server, App;
before(async () => {
  React = (await import('react')).default;
  server = await import('react-dom/server');
  App = await import('./.build/app.bundle.mjs');
});

const PAGE = 'We cut process heat emissions by up to 70 percent.';
const audit = {
  ...normalizeAudit(JSON.stringify({
    summary: 'SUMMARY_TEXT', centralProposition: 'PROP', propositionVerdict: 'VERDICT',
    scores: DIMENSIONS.map((d, i) => ({ id: d.id, score: (i % 9) + 2, rationale: `WHY_${d.id}`, evidence: [{ quote: 'We cut process heat emissions by up to 70 percent', url: 'https://acme.com' }] })),
    strongest: ['writing'], weakest: ['positioning'], personality: { current: 'C', recommended: 'R' },
    audiences: [{ audience: 'Customers', needs: 'n', answered: 'partly', missing: 'm' }],
    commercial: [{ question: 'Q', verdict: 'mixed', note: 'n' }],
    competitors: [{ name: 'RIVAL', positioning: 'p', contrast: 'c', url: 'https://rival.com' }],
    pages: [{ url: 'https://acme.com', area: 'Homepage', verdict: 'v' }], gaps: ['GAP'],
    recommendations: [{ title: 'REC_TITLE', type: 'copy', impact: 'high', detail: 'd' }],
    positioning: { territory: 'T', valueProposition: 'V', narrative: 'N', purpose: 'P', messages: ['M'], proofPoints: ['PP'], themes: ['TH'] },
    copy: [{ kind: 'homepage', original: 'Old', proposed: 'NEW_LINE', why: 'w' }],
    external: { summary: 'EXTERNAL_TEXT', linkedin: 'L', media: 'M', recognition: 'R', sources: [] },
    limitations: ['L'], conclusion: 'C',
  }), { pages: [{ text: PAGE }] }),
  pagesRead: 9, discovery: { missing: ['Careers'], urls: [] }, auditedAt: '2026-12-15T10:00:00Z',
};

test('the full audit renders its scores, recommendations, rewrite and the separate outside view', () => {
  const html = server.renderToStaticMarkup(React.createElement(App.CopyAuditPanel, { a: audit }));
  ['SUMMARY_TEXT', 'REC_TITLE', 'NEW_LINE', 'EXTERNAL_TEXT', 'RIVAL', ...DIMENSIONS.map(d => d.label)].forEach(x => assert.ok(html.includes(x), x));
});

test('the client version renders too', () => {
  const html = server.renderToStaticMarkup(React.createElement(App.CopyAuditPanel, { a: clientCopyAudit(audit) }));
  assert.ok(html.includes('SUMMARY_TEXT'));
});

test('v5.11.0: the Impact Voice panel renders a full result and the client view', async () => {
  const iv = await import('../src/lib/impactVoice.js');
  const pages = [{ url: 'https://a.com', area: 'home', text: 'Our heat pumps cut process emissions by 70 percent, verified by TUV, for food plants across the Midwest.' }, { url: 'https://a.com/s', area: 'sustainability', text: 'We must comply with Scope 3 disclosure requirements under CSRD and our materiality assessment. We missed our 2025 waste target and say why.' }];
  const s = iv.impactSentences(pages);
  const judged = iv.normalizeImpact({ summary: 'IV_SUMMARY', tags: s.map(x => ({ n: x.n, frame: x.n === 1 ? 'innovation' : 'obligation', benefit: true })), audience: 'insiders', audienceWhy: '', commercialStory: 'COMM', impactStory: 'IMP', alignment: 5, alignmentWhy: '', progress: 'strong', voice: 'quiet', progressWhy: '', scars: { datedTargets: true, progressReported: false, candour: 'some', candourQuote: '', consistency: 6, consistencyNote: '' }, growth: { valueLink: 'some', valueQuote: '', quantifiedProof: false, proofQuote: '' }, engines: [], newsTone: 'none', verification: [], recognition: [], investor: { mentioned: 'unknown', note: '', url: '' }, gaps: [], recommendations: [{ title: 'IV_REC', detail: 'd' }] }, { material: pages.map(p => p.text).join(' '), sentences: s });
  const v = iv.buildImpactVoice({ gathered: { pageM: iv.pageMeasures(pages, s), sentences: s }, judged });
  const html = server.renderToStaticMarkup(React.createElement(App.ImpactVoicePanel, { v, adjustments: iv.impactAdjustments(v), shifts: [{ id: 'trust', name: 'Trust', delta: 1 }] }));
  ['IV_SUMMARY', 'Whispering', 'Relevance', 'Show your scars', 'Investors and regulators', 'IV_REC', 'Attribute adjustments', 'How your impact story moved your foundations', 'An issue'].forEach(x => assert.ok(html.includes(x), x));
  const cl = server.renderToStaticMarkup(React.createElement(App.ImpactVoicePanel, { v: iv.clientImpactVoice(v), client: true, adjustments: iv.impactAdjustments(v) }));
  assert.ok(cl.includes('IV_SUMMARY') && !cl.includes('Attribute adjustments'), 'clients see no attribute adjustments');
  assert.equal(server.renderToStaticMarkup(React.createElement(App.ImpactVoicePanel, { v: null })), '');
});

test('v5.12.0: the refresh panel offers the refresh, then shows before and after', async () => {
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const iv = await import('../src/lib/impactVoice.js');
  const old = Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }]));
  const st = { busy: false, msg: '', error: null };
  const offer = server.renderToStaticMarkup(React.createElement(App.ImpactRefreshPanel, { scores: old, state: st }));
  assert.match(offer, /Refresh for Impact Voice/);
  assert.match(offer, /data-field="iv-refresh-run"/);
  const after = Object.fromEntries(ATTRIBUTES.map((a, i) => [a.id, { score: i === 0 ? 54 : 51, impactVoiceApplied: i === 0 ? 4 : 0 }]));
  Object.assign(after, { frameworkVersion: '2.20', impactVoice: { index: 66 }, impactRefresh: { at: '2026-12-16T10:00:00Z', before: iv.scoreSnapshot(old) } });
  const shown = server.renderToStaticMarkup(React.createElement(App.ImpactRefreshPanel, { scores: after, state: st }));
  assert.match(shown, /data-field="iv-refresh-result"/);
  assert.match(shown, /From the index/);
  assert.match(shown, /\+4/);
  assert.match(shown, /run-to-run variation/);
  const done = Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }]));
  done.impactVoice = { index: 66 };
  assert.equal(server.renderToStaticMarkup(React.createElement(App.ImpactRefreshPanel, { scores: done, state: st })), '');
});

test('v5.13.0: the review panel shows each comment, and asks for verification where the rule needs it', async () => {
  const dr = await import('../src/lib/draftReview.js');
  const comments = [{ id: 'c1', page: 3, author: 'K', comment: 'Into a cohesive story.', anchor: 'a story' }, { id: 'c2', page: 14, author: 'K', comment: 'Can we remove all of this?', anchor: 'Talk to us' }, { id: 'c3', page: 9, author: 'K', comment: 'Lost', anchor: 'nowhere' }];
  const located = { c1: { found: true, exact: true, confidence: 1, page: 'Your score', text: 'Into a story. Scores 52.', scopes: [] }, c2: { found: true, exact: true, confidence: 1, page: 'Back page', text: 'Talk to us about your 52.', scopes: [{ level: 0, up: 0, text: 'Talk to us about your 52.' }, { level: 1, up: 1, text: 'Let’s talk. Talk to us about your 52.' }] }, c3: { found: false } };
  const revisions = { c1: { action: 'rewrite', kind: 'wording', text: 'Into a cohesive story. Scores 52.', note: '', check: '' }, c2: { action: 'remove', kind: 'remove-copy', text: '', note: '', check: '' } };
  const items = dr.buildReview({ comments, located, revisions });
  const html = server.renderToStaticMarkup(React.createElement(App.DraftReviewPanel, { review: { items, base: { v: 2 }, matched: true, file: 'x.pdf' }, setReview: () => {}, onApply: () => {}, onOpen: () => {} }));
  assert.match(html, /3 comments on x\.pdf/);
  assert.match(html, /Matched to draft 2/);
  assert.match(html, /Needs your verification: Removes copy, with 52/);
  assert.match(html, /The block around it/);
  assert.match(html, /could not be matched/);
  assert.match(html, /Accept a revision to make the next draft/);
  const done = server.renderToStaticMarkup(React.createElement(App.DraftReviewPanel, { review: { items, base: { v: 2 }, done: 3, checks: [] }, setReview: () => {}, onApply: () => {}, onOpen: () => {} }));
  assert.match(done, /Draft 3 is saved/);
  assert.equal(server.renderToStaticMarkup(React.createElement(App.DraftReviewPanel, { review: null })), '');
});
