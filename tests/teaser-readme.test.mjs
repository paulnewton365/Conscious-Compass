// v5.7.0: the long-form read in the Teaser Pack carries everything the web
// read shows: what the lenses rest on, the sustainability narrative, the view
// from outside, the channels with ChatGPT and X, and earned creative, on pages
// of their own that break between items.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportData, flowSections, methodNote } from '../src/lib/teaserReport.js';
import { exportTeaserReportPdf } from '../src/lib/scorecard.js';
import { ATTRIBUTES } from '../src/data/rubric.js';

const base = () => ({
  brandName: 'Acme Heat', websiteUrl: 'https://acmeheat.com', scoredAt: '2026-12-14T10:00:00Z', overall: 57, stage: 'Establishing', frameworkVersion: '2.19',
  headline: 'h', summary: 's', opportunity: 'o', lensScores: { reputation: 54, trust: 61, relevance: 49, authenticity: 63 },
  services: [{ title: 'AI search visibility', why: 'w', attributes: ['Aware'], impact: 'i', beyondCatalogue: true }], fullAssessmentWouldResolve: ['Q?'],
  scores: Object.fromEntries([...ATTRIBUTES.map(a => [a.id, { score: 55, confidence: 'medium', rationale: 'r' }]), ['trustFindings', []]]),
});
const full = () => ({
  ...base(),
  lensEvidence: { reputation: { issues: 1, worst: 'moderate', gaps: 2 }, trust: { issues: 0 }, relevance: { issues: 0 }, authenticity: { issues: 0 } },
  negativeTriggers: [{ text: 'TRIGGER_TEXT', lens: 'reputation', source: 'ChatGPT' }],
  thesis: { present: true, summary: 'THESIS_SUMMARY', progress: 'moderate', voice: 'quiet', verdict: { label: 'Quiet progress', meaning: 'm' }, tenets: { inside: { level: 'breaking', reason: 'TENET_REASON' } } },
  chatgptView: { excerpt: 'CHATGPT_EXCERPT', askedAt: '2026-12-14T09:00:00Z', sources: 6 },
  xPulse: { level: 'low', replies: 'rarely', summary: ['X_SUMMARY'] },
  outsideIn: {
    category: { questions: ['q'], entities: [{ id: 'brand', name: 'Acme Heat' }, { id: 'p0', name: 'RIVAL_NAME' }], share: { brand: { pct: 12 }, p0: { pct: 41 } }, bySource: { chatgpt: { answered: 1 } }, rows: [{}] },
    aiAccuracy: { checked: ['chatgpt'], counts: { high: 1, medium: 0, low: 0 }, summary: '', omissions: [], errors: [{ engines: ['chatgpt'], kind: 'wrong', severity: 'high', claim: 'ACCURACY_CLAIM', engineQuote: 'q', siteQuote: 's', fix: 'f' }] },
    timeline: { stability: 'evolving', summary: 'TIMELINE_SUMMARY', points: [{ label: 'Today', date: '2026-12-14', found: true, purpose: 'p', themes: [] }] },
    readiness: { score: 68, crawlers: [], items: [{ id: 'a', label: 'READINESS_ITEM', status: 'fail', detail: 'd' }] },
    shareOfSearch: { measurable: true, geo: 'US', brands: [{ term: 'Acme Heat', share: 18, direction: 'rising' }], related: { brand: { term: 'Acme Heat', rising: [{ query: 'RELATED_QUERY', growth: 'Breakout' }], top: [] } } },
    greenClaims: { counts: { high: 1, medium: 0, low: 0 }, summary: '', claims: [{ risk: 'high', quote: 'GREEN_QUOTE', why: 'w', fix: 'f' }] },
  },
  channels: { rows: [{ id: 'b', label: 'CHANNEL_LABEL', kind: 'owned', status: 'quiet' }], leaders: [{ name: 'LEADER_NAME', purposeTalk: 'sometimes', platforms: [] }], reviews: [{ site: 'REVIEW_SITE', rating: 4.4, count: 38 }] },
});

test('every section the web read shows becomes a section of the read', () => {
  const titles = flowSections(reportData(full())).map(s => s.title);
  assert.deepEqual(titles, ['Behind the four lenses', 'Sustainability narrative', 'The view from outside', 'Beyond the main channels', 'How earned creative could help']);
  // Earned creative shows whenever there are scores, as on the web read.
  assert.deepEqual(flowSections(reportData(base())).map(s => s.title), ['How earned creative could help'], 'only what the read holds');
});

test('the PDF carries every new section, ChatGPT and X always, and the method names what ran', async () => {
  const { jsPDF } = await import('jspdf');
  const { pdf } = await exportTeaserReportPdf(full(), { jsPDF, save: false, fonts: {} });
  const raw = pdf.output();
  const pages = pdf.internal.getNumberOfPages();
  ['TRIGGER_TEXT', 'THESIS_SUMMARY', 'TENET_REASON', 'RIVAL_NAME', 'ACCURACY_CLAIM', 'TIMELINE_SUMMARY', 'READINESS_ITEM', 'RELATED_QUERY', 'GREEN_QUOTE', 'CHANNEL_LABEL', 'LEADER_NAME', 'REVIEW_SITE', 'CHATGPT_EXCERPT', 'X_SUMMARY', 'BEYOND THE CATALOG', 'How earned creative could help']
    .forEach(s => assert.ok(raw.includes(s), s));
  assert.ok(raw.includes(`${String(pages).padStart(2, '0')} / ${String(pages).padStart(2, '0')}`), 'the last footer shows the real total');
  assert.ok(raw.indexOf('How earned creative could help') < raw.indexOf('Where marketing would move this score'));
  const m = methodNote(full());
  assert.match(m, /ChatGPT's answer to a buyer's question/);
  assert.match(m, /a green claims risk screen/);
  assert.ok(!/[—–]/.test(m));
});

test('a long section breaks between items onto a continued page', async () => {
  const { jsPDF } = await import('jspdf');
  const p = full();
  p.outsideIn.greenClaims.claims = Array.from({ length: 15 }, (_, i) => ({ risk: 'medium', quote: `Claim number ${i + 1} on the website about being green`, why: 'A reason that runs to a couple of lines so the section grows long enough to need a second page. '.repeat(2), fix: 'A fix.' }));
  const { pdf } = await exportTeaserReportPdf(p, { jsPDF, save: false, fonts: {} });
  const raw = pdf.output();
  assert.ok(raw.includes('THE VIEW FROM OUTSIDE, CONTINUED'));
  assert.ok(raw.includes('Claim number 15 on the website'));
});
