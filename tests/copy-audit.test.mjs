// v5.9.0: the website copy audit (Corporate Brand & Communications Audit).
// Stage 1 discovers the pages that carry the narrative; Stage 2 has ChatGPT
// score them on twelve standard dimensions with one JSON schema. The scores
// feed the website analysis and the Compass scoring, and the audit reaches
// the report, the client link, the Word report and the report draft.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as docx from 'docx';
import JSZip from 'jszip';
import { areaOf, pickPages, auditBrief, AUDIT_SCHEMA, normalizeAudit, auditPromptBlock, auditText, DIMENSIONS, AREAS } from '../src/lib/copyAudit.js';
import { discoverSite, startCopyAudit, waitForCopyAudit } from '../src/lib/copyAuditClient.js';
import { startAudit, auditStatus, AUDIT_MODELS } from '../api/copy-audit.js';
import { sitemapUrls } from '../api/scrape.js';
import { copyAuditDocument } from '../src/lib/copyAuditDocx.js';

const PAGE = 'Acme Heat builds industrial heat pumps for food and beverage plants. We cut process heat emissions by up to 70 percent. '.repeat(6);
const rawAudit = (over = {}) => JSON.stringify({
  summary: 'SUMMARY', centralProposition: 'Industrial heat, decarbonized.', propositionVerdict: 'Clear but generic.',
  scores: DIMENSIONS.map((d, i) => ({ id: d.id, score: (i % 10) + 1, rationale: `WHY_${d.id}`, evidence: [{ quote: 'We cut process heat emissions by up to 70 percent', url: 'https://acme.com' }, { quote: 'An invented line the site never says', url: 'https://acme.com' }] })),
  strongest: ['writing', 'trust', 'nonsense'], weakest: ['positioning'],
  personality: { current: 'Engineer', recommended: 'Confident guide' },
  audiences: [{ audience: 'Customers', needs: 'n', answered: 'partly', missing: 'm' }],
  commercial: [{ question: 'Easier to buy from?', verdict: 'mixed', note: 'n' }],
  competitors: [{ name: 'RIVAL', positioning: 'p', contrast: 'c', url: 'https://rival.com' }],
  pages: [{ url: 'https://acme.com', area: 'Homepage', verdict: 'PAGE_VERDICT' }],
  gaps: ['GAP'], recommendations: [{ title: 'REC', type: 'strategic', impact: 'high', detail: 'd' }],
  positioning: { territory: 'T', valueProposition: 'V', narrative: 'N', purpose: 'P', messages: ['M'], proofPoints: ['PP'], themes: ['TH'] },
  copy: [{ kind: 'homepage', original: 'Old', proposed: 'NEW_HEADLINE', why: 'w' }],
  external: { summary: 'EXTERNAL', linkedin: 'L', media: 'MEDIA', recognition: 'R', sources: [{ title: 's', url: 'https://news.com/a' }, { title: 'bad', url: 'not a url' }] },
  limitations: ['LIMIT'], conclusion: 'CONCLUSION', ...over,
});

test('Stage 1: addresses sort into the website areas; legal pages and other sites are left out', () => {
  assert.equal(areaOf('https://acme.com/'), 'home');
  assert.equal(areaOf('https://acme.com/en/about-us'), 'about');
  assert.equal(areaOf('https://acme.com/customer-stories'), 'cases');
  assert.equal(areaOf('https://acme.com/investor-relations/reports'), 'investors');
  assert.equal(areaOf('https://acme.com/privacy'), null);
  assert.equal(areaOf('https://acme.com/x', 'Our leadership'), 'leadership');
  const picks = pickPages('https://acme.com', [{ url: '/about', text: 'About' }, { url: '/news', text: 'News' }, { url: 'https://other.com/about', text: 'About' }, { url: '/contact', text: 'Contact' }],
    ['https://acme.com/news/2026/report', 'https://acme.com/careers', 'https://acme.com/case-studies', 'https://acme.com/case-studies/dairy']);
  assert.deepEqual(picks.map(p => p.url), ['https://acme.com/about', 'https://acme.com/news', 'https://acme.com/news/2026/report', 'https://acme.com/careers', 'https://acme.com/case-studies', 'https://acme.com/case-studies/dairy']);
  assert.equal(AREAS.length, 12);
});

test('Stage 1: the sitemap is read from robots.txt, an index followed one level, same host only', async () => {
  const f = async (u) => ({ ok: true, text: async () => (u.endsWith('robots.txt') ? 'Sitemap: https://acme.com/sm-index.xml' : u.endsWith('sm-index.xml') ? '<sitemapindex><sitemap><loc>https://acme.com/post-sitemap.xml</loc></sitemap><sitemap><loc>https://acme.com/page-sitemap.xml</loc></sitemap></sitemapindex>' : u.endsWith('page-sitemap.xml') ? '<urlset><url><loc>https://acme.com/about</loc></url><url><loc>https://elsewhere.com/x</loc></url></urlset>' : '<urlset><url><loc><![CDATA[ https://www.acme.com/news/a ]]></loc></url></urlset>') });
  const urls = await sitemapUrls('https://acme.com', f);
  assert.deepEqual(urls.sort(), ['https://acme.com/about', 'https://www.acme.com/news/a']);
});

test('Stage 1: discovery reads the homepage, the sitemap and the picked pages, and names missing areas', async () => {
  const seen = [];
  const fetchImpl = async (u) => {
    seen.push(u);
    const q = new URL(u, 'https://app.test').searchParams;
    const json = (b) => ({ ok: true, status: 200, json: async () => b });
    if (q.get('sitemap') === '1') return json({ urls: ['https://acme.com/careers'] });
    const url = q.get('url');
    if (url === 'https://acme.com') return json({ text: PAGE, readable: `# Home\n${PAGE}`, links: [{ url: 'https://acme.com/about', text: 'About' }] });
    if (url.endsWith('/about')) return json({ text: `About us. ${PAGE}`.slice(0, 900) });
    return json({ error: 'nope' });
  };
  const d = await discoverSite({ websiteUrl: 'acme.com' }, { fetchImpl });
  assert.deepEqual(d.pages.map(p => p.area), ['home', 'about']);
  assert.ok(d.pages[0].text.startsWith('# Home'), 'headings kept');
  assert.deepEqual(d.failed, ['https://acme.com/careers']);
  assert.ok(d.missing.includes('Investor relations') && d.missing.includes('Careers'));
  assert.ok(seen.some(u => u.includes('links=1')));
});

test('Stage 2: the brief carries the framework, the pages and the missing areas; the schema is strict', () => {
  const b = auditBrief({ brand: 'Acme', url: 'https://acme.com', sector: 'Energy', pages: [{ url: 'https://acme.com/about', area: 'about', areaLabel: 'About / who we are', text: 'ABOUT_TEXT' }], missing: ['Investor relations'] });
  ['ABOUT_TEXT', '=== PAGE 1: https://acme.com/about (area: About / who we are) ===', 'Investor relations', 'Keep what the company says about itself (the website) separate', '9 to 10: exceptional', 'thought_leadership', 'commercial effectiveness', 'Do not invent capabilities'].forEach(x => assert.ok(b.includes(x), x));
  const strict = (s) => {
    if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required.sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(strict); }
    if (s.type === 'array') strict(s.items);
  };
  strict(AUDIT_SCHEMA);
  assert.deepEqual(AUDIT_SCHEMA.properties.scores.items.properties.id.enum, DIMENSIONS.map(d => d.id));
});

test('the audit is checked: twelve dimensions, scores 1 to 10, only quotes the site says, valid source links', () => {
  const a = normalizeAudit(rawAudit(), { pages: [{ text: PAGE }] });
  assert.equal(a.scores.length, 12);
  assert.ok(a.scores.every(s => s.score >= 1 && s.score <= 10));
  assert.deepEqual(a.scores[0].evidence.map(e => e.quote), ['We cut process heat emissions by up to 70 percent']);
  assert.deepEqual(a.strongest, ['writing', 'trust']);
  assert.equal(a.external.sources.length, 1);
  assert.equal(a.overall, Math.round((a.scores.reduce((x, s) => x + s.score, 0) / 12) * 10) / 10);
  const clamped = normalizeAudit(rawAudit({ scores: DIMENSIONS.map(d => ({ id: d.id, score: 14, rationale: '', evidence: [] })) }), { pages: [] });
  assert.ok(clamped.scores.every(s => s.score === 10));
  assert.equal(normalizeAudit(rawAudit({ scores: [] })), null, 'too few dimensions');
  assert.equal(normalizeAudit('nonsense'), null);
});

test('the audit feeds the Compass: each dimension names the attributes it informs', () => {
  const a = { ...normalizeAudit(rawAudit(), { pages: [{ text: PAGE }] }), pagesRead: 14 };
  const block = auditPromptBlock(a);
  assert.match(block, /^WEBSITE COPY AND COMMUNICATIONS AUDIT \(CBCA-1, by ChatGPT over 14 pages/);
  assert.match(block, /Differentiation -> AWAKE/);
  assert.match(block, /Trust building -> REFLECTIVE/);
  assert.match(block, /external reputation section is not website evidence/);
  assert.match(auditText(a), /overall/);
  assert.equal(auditPromptBlock(null), '');
});

test('the job: a background Responses call with web search and the JSON schema, then polled', async () => {
  assert.deepEqual(AUDIT_MODELS({}), ['gpt-6.2-astra', 'chat-latest']);
  let sent = null;
  const ok = await startAudit('B'.repeat(600), { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async (u, o) => { sent = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ id: 'resp_123', model: 'm' }) }; } });
  assert.deepEqual(ok, { id: 'resp_123', model: 'm' });
  assert.equal(sent.background, true);
  assert.equal(sent.store, true);
  assert.deepEqual(sent.tools, [{ type: 'web_search' }]);
  assert.equal(sent.text.format.type, 'json_schema');
  assert.equal(sent.text.format.strict, true);
  const tried = [];
  await startAudit('B', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async (u, o) => { tried.push(JSON.parse(o.body).model); return tried.length === 1 ? { ok: false, status: 400, json: async () => ({ error: { message: 'The model does not support background' } }) } : { ok: true, json: async () => ({ id: 'resp_9' }) }; } });
  assert.deepEqual(tried, ['gpt-6.2-astra', 'chat-latest']);
  const st = (body) => auditStatus('resp_123', { env: { OPENAI_API_KEY: 'k' }, fetchImpl: async () => ({ ok: true, json: async () => body }) });
  assert.deepEqual(await st({ status: 'in_progress' }), { status: 'in_progress' });
  assert.equal((await st({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"a":1}' }] }] })).text, '{"a":1}');
  assert.match((await st({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } })).error, /ran out of room/);
  assert.match((await auditStatus('../x', { env: { OPENAI_API_KEY: 'k' } })).error, /Not a valid job id/);
});

test('the runner: start, wait, and a finished audit carries what was read', async () => {
  const discovery = { pages: [{ url: 'https://acme.com', area: 'home', areaLabel: 'Homepage', text: PAGE }], found: ['home'], missing: ['Careers'] };
  let polls = 0;
  const fetchImpl = async (u, o) => {
    const b = JSON.parse(o.body);
    if (b.action === 'start') { assert.ok(b.brief.includes('Acme')); return { ok: true, json: async () => ({ id: 'resp_1', model: 'm' }) }; }
    polls++;
    return { ok: true, json: async () => (polls < 2 ? { status: 'in_progress' } : { status: 'completed', text: rawAudit(), model: 'm' }) };
  };
  const s = await startCopyAudit({ brand: 'Acme', url: 'https://acme.com' }, discovery, fetchImpl);
  assert.equal(s.id, 'resp_1');
  const out = await waitForCopyAudit('resp_1', discovery, { fetchImpl, sleep: async () => {}, every: 0 });
  assert.equal(out.audit.pagesRead, 1);
  assert.deepEqual(out.audit.discovery.missing, ['Careers']);
  assert.ok(out.audit.auditedAt);
});

test('the Word audit follows the brief\'s output structure', async () => {
  const a = { ...normalizeAudit(rawAudit(), { pages: [{ text: PAGE }] }), pagesRead: 1, discovery: { missing: ['Careers'], urls: [{ url: 'https://acme.com', area: 'Homepage' }] }, auditedAt: '2026-12-15T10:00:00Z' };
  const buf = await docx.Packer.toBuffer(copyAuditDocument(docx, a, { brand: 'Acme', url: 'https://acme.com' }));
  const xml = await (await JSZip.loadAsync(buf)).file('word/document.xml').async('string');
  ['1. Executive summary', '2. Scorecard', '3. The twelve dimensions', '4. Page by page', '6. Strategic recommendations', '8. Illustrative copy improvements', '9. Commercial effectiveness', '11. What others say', 'SUMMARY', 'NEW_HEADLINE', 'RIVAL', 'EXTERNAL', 'PAGE_VERDICT', 'CONCLUSION', 'LIMIT'].forEach(x => assert.ok(xml.includes(x), x));
  assert.ok(!/[—–]/.test(xml));
});

test('the app: run, resume, score, show and export', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('data-field="ca-run"'));
  assert.ok(app.includes('if (assessmentData.copyAuditJob?.id && !caBusy) waitCa(assessmentData.copyAuditJob);'), 'a running job resumes');
  assert.ok(app.includes("${assessmentData.copyAudit ? `\\n${auditPromptBlock(assessmentData.copyAudit)}"), 'the website analysis reads it');
  assert.ok(app.includes("${scoringInputs.website?.copyAudit ? `\\n${auditPromptBlock(scoringInputs.website.copyAudit)}"), 'the Compass scoring reads it');
  assert.ok(app.includes('id="copy-audit"'), 'report section');
  assert.ok(app.includes("copyAudit: assessments.website?.copyAudit || null, impactVoice: assessments.website?.impactVoice || null });"), 'the client link carries it');
  assert.ok(app.includes('// ── WEBSITE COPY AND COMMUNICATIONS (v5.9.0)'), 'Word report');
  assert.ok(app.includes('copyAudit: assessments.website?.copyAudit || null,'), 'report draft');
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.ok(vercel.functions['api/copy-audit.js']);
});
