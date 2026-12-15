// v5.7.1: the full assessment's Word document carries the view from outside
// and the channels beyond the main four, from the same described sections as
// the teaser read's pages. Built here as a real .docx and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as docx from 'docx';
import JSZip from 'jszip';
import { readSections, readSectionItemsDocx } from '../src/lib/readSections.js';

const data = {
  outsideIn: {
    category: { questions: ['q'], entities: [{ id: 'brand', name: 'Acme Heat' }, { id: 'p0', name: 'RIVAL_NAME' }], share: { brand: { pct: 12 }, p0: { pct: 41 } }, bySource: { chatgpt: { answered: 1 } }, rows: [{}] },
    aiAccuracy: { checked: ['chatgpt'], counts: { high: 1, medium: 0, low: 0 }, summary: '', omissions: [], errors: [{ engines: ['chatgpt'], kind: 'wrong', severity: 'high', claim: 'ACCURACY_CLAIM', engineQuote: 'q', siteQuote: 's', fix: 'f' }] },
    timeline: { stability: 'evolving', summary: 'TIMELINE_SUMMARY', points: [{ label: 'Today', date: '2026-12-14', found: true, purpose: 'p', themes: [] }] },
    readiness: { score: 68, crawlers: [], items: [{ id: 'a', label: 'READINESS_ITEM', status: 'fail', detail: 'd' }] },
    proof: { verdict: 'PROOF_VERDICT', registries: [{ registry: 'SBTi', status: 'committed', detail: 'd' }], certifications: [{ name: 'B Corp', detail: 'd' }], challenges: [{ type: 'journalism', summary: 'CHALLENGE_SUMMARY', date: '2025' }] },
    shareOfSearch: { measurable: true, geo: 'US', brands: [{ term: 'Acme Heat', share: 18, direction: 'rising' }], related: { brand: { term: 'Acme Heat', rising: [{ query: 'RELATED_QUERY', growth: 'Breakout' }], top: [] } } },
    paid: { google: { total: 4, active: 2, formats: { text: 2, image: 1, video: 1 }, first: '2025-01', messages: ['PAID_MESSAGE'] }, social: { messageFit: 'partly', purposeInPaid: 'present', platforms: [{ platform: 'Meta', status: 'active', adsSeen: 3, messages: [] }], fitNote: '' } },
    greenClaims: { counts: { high: 1, medium: 0, low: 0 }, summary: '', claims: [{ risk: 'high', quote: 'GREEN_QUOTE', why: 'w', fix: 'f' }] },
  },
  channels: { rows: [{ id: 'b', label: 'CHANNEL_LABEL', kind: 'owned', status: 'quiet' }], leaders: [{ name: 'LEADER_NAME', purposeTalk: 'sometimes', platforms: [] }], reviews: [{ site: 'REVIEW_SITE', rating: 4.4, count: 38 }] },
};

test('the full assessment gets two sections: the view from outside and the channels', () => {
  assert.deepEqual(readSections(data).map(s => s.title), ['The view from outside', 'Beyond the main channels']);
  assert.deepEqual(readSections({ outsideIn: null, channels: null }), []);
});

test('a real Word file carries every read, with no em dashes', async () => {
  const pal = { SANS: 'Hanken Grotesk', SERIF: 'Newsreader', INK: '15171A', MUTED: '5B6068', POS: '2F6B55', LINE_SPACING: { line: 276, lineRule: 'auto' } };
  const children = readSections(data).flatMap(sec => [new docx.Paragraph({ children: [new docx.TextRun(sec.title)] }), ...readSectionItemsDocx(sec.items, docx, pal)]);
  const buf = await docx.Packer.toBuffer(new docx.Document({ sections: [{ children }] }));
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  ['RIVAL_NAME', 'ACCURACY_CLAIM', 'TIMELINE_SUMMARY', 'READINESS_ITEM', 'PROOF_VERDICT', 'CHALLENGE_SUMMARY', 'RELATED_QUERY', 'PAID_MESSAGE', 'GREEN_QUOTE', 'CHANNEL_LABEL', 'LEADER_NAME', 'REVIEW_SITE', 'THIRD-PARTY PROOF', 'PAID MEDIA']
    .forEach(s => assert.ok(xml.includes(s), s));
  assert.ok(!/[—–]/.test(xml));
});

test('the Word export places them after the AI engines chart', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const a = app.indexOf('// ── HOW THE AI ENGINES SEE THE BRAND (v4.25.6)');
  const b = app.indexOf('...furtherSections.flatMap(sec => [...secHead(sec.eyebrow, sec.title), ...docxItems(sec.items)])');
  const c = app.indexOf('// ── SUSTAINABILITY NARRATIVE (framework 2.10)');
  assert.ok(a > 0 && a < b && b < c);
});
