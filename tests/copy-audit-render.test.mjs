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
