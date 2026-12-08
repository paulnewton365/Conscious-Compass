// The view from outside (v4.27.0): AI readiness, purpose over time,
// third-party proof and category visibility.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as o from '../src/lib/outsideIn.js';
import * as api from '../api/outside-in.js';
import * as media from '../api/media-audit.js';
import * as client from '../src/lib/outsideInClient.js';
import { buildTeaserScoringPrompt, makeTeaserClientPayload, TEASER_VERSION } from '../src/lib/teaser.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T00:00:00Z');

test('robots.txt: search crawlers blocked, training crawlers blocked, the * group', () => {
  const robots = `User-agent: *\nDisallow: /admin\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: PerplexityBot\nDisallow: /\n\nSitemap: https://acme.com/sitemap.xml`;
  const p = o.parseRobots(robots);
  assert.deepEqual(p.sitemaps, ['https://acme.com/sitemap.xml']);
  assert.equal(o.crawlerAccess(p, 'GPTBot').status, 'blocked');
  assert.equal(o.crawlerAccess(p, 'CCBot').status, 'blocked', 'grouped agents share rules');
  assert.equal(o.crawlerAccess(p, 'PerplexityBot').status, 'blocked');
  assert.equal(o.crawlerAccess(p, 'OAI-SearchBot').status, 'limited', 'falls back to *');
  assert.equal(o.crawlerAccess(o.parseRobots('User-agent: *\nDisallow: /\nAllow: /'), 'ClaudeBot').status, 'allowed');
  assert.equal(o.crawlerAccess(o.parseRobots(''), 'Googlebot').status, 'allowed');
});

test('readiness: a blocked search crawler fails; structured data, llms.txt and the sitemap are read', () => {
  const html = `<html><head><meta name="description" content="Acme builds geothermal plants for utilities."><meta property="og:title" content="Acme">
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Acme","sameAs":["https://linkedin.com/company/acme","https://x.com/acme"]},{"@type":"WebSite"},{"@type":"Service"}]}</script></head></html>`;
  const sitemap = '<urlset><url><loc>a</loc><lastmod>2026-11-20</lastmod></url><url><loc>b</loc><lastmod>2025-01-01</lastmod></url></urlset>';
  const r = o.readinessChecks({ robots: 'User-agent: PerplexityBot\nDisallow: /', llms: '# Acme\n> Geothermal plants for utilities.', html, sitemap }, NOW);
  const byId = Object.fromEntries(r.items.map(i => [i.id, i]));
  assert.equal(byId.search.status, 'fail');
  assert.match(byId.search.detail, /PerplexityBot \(Perplexity\)/);
  assert.equal(byId.organization.status, 'pass');
  assert.equal(byId.offerings.status, 'pass');
  assert.equal(byId.llms.status, 'pass');
  assert.equal(byId.sitemap.status, 'pass');
  assert.match(byId.sitemap.detail, /2026-11-20 \(16 days ago\)/);
  assert.ok(r.score > 50 && r.score < 100);
  const unread = o.readinessChecks({ robots: null, robotsStatus: 403, html: '' }, NOW);
  assert.equal(unread.items[0].status, 'warn', 'an unread robots.txt is not called a block');
  assert.match(o.readinessText(r, { url: 'https://acme.com' }), /^\[API Data\] AI readiness/);
  assert.match(o.readinessPromptBlock(r), /COGENT .* ATTENTIVE/);
});

test('purpose over time: links from archived pages, readable text, the reading normalised', () => {
  const links = o.htmlLinks('<a href="/about-us">About us</a><a href="https://web.archive.org/web/20230101000000id_/https://acme.com/team">Team</a>', 'https://acme.com');
  assert.deepEqual(links.map(l => l.url), ['https://acme.com/about-us', 'https://acme.com/team']);
  assert.equal(o.htmlToReadable('<nav>Menu</nav><p>We exist to <b>end</b> fossil heat.</p><script>x</script>'), 'We exist to end fossil heat.');
  const pts = [{ label: '3 years ago', date: '2023-12-01', text: 'x' }, { label: 'Today', date: '2026-12-06', text: 'y' }, { label: '2 years ago', date: null, text: '' }];
  const t = o.normalizeTimeline('```json\n{"points":[{"label":"3 years ago","purpose":"Geothermal everywhere — fast","themes":["drilling"]},{"label":"Today","purpose":"Clean firm heat for industry","themes":["industry","heat"]}],"stability":"evolving","summary":"Same mission, sharper focus.","changes":["From drilling to customers"]}\n```', pts);
  assert.equal(t.stability, 'evolving');
  assert.ok(!/[—–]/.test(t.points[0].purpose));
  assert.equal(t.points[2].found, false);
  assert.match(o.timelineText(t), /Stability: Evolving/);
  assert.match(o.timelinePromptBlock(t), /VISIONARY .* REFLECTIVE/);
  assert.equal(o.normalizeTimeline('{}', [{ label: 'Today', text: '' }]), null, 'nothing found is no timeline');
});

test('third-party proof: never verified without a page; challenges need links; counts', () => {
  const p = o.normalizeProof({
    registries: [
      { registry: 'SBTi', status: 'verified', detail: 'Near-term target validated 2024', url: 'https://sciencebasedtargets.org/x' },
      { registry: 'CDP', status: 'verified', detail: 'A-', url: '' },
      { registry: 'B Corp', status: 'not_found', detail: '', url: '' },
      { registry: 'RE100', status: 'committed', detail: 'Joined 2025', url: 'https://there100.org/x' },
      { registry: '1% for the Planet', status: 'not_relevant', detail: '', url: '' },
    ],
    certifications: [{ name: 'ISO 14001', detail: 'Certified sites', url: 'https://acme.com/iso' }, { name: 'No link', detail: '', url: '' }],
    challenges: [{ type: 'regulator', summary: 'UK ASA ruled an ad misleading', date: '2025-03', url: 'https://asa.org.uk/x' }],
    summary: 'Mostly backed.', verdict: 'Commitments are real; one ruling stands against a claim.',
  });
  assert.equal(p.registries.find(r => r.registry === 'CDP').status, 'not_found', 'verified without a page is not counted');
  assert.equal(p.certifications.length, 1);
  assert.deepEqual(o.proofCounts(p), { proven: 2, committed: 1, challenges: 1 });
  assert.match(o.proofText(p), /^\[Perplexity audit: third-party proof/);
  assert.ok(!o.proofText(p).includes('1% for the Planet'), 'not relevant registries are left out');
  assert.match(o.proofPromptBlock(p), /2 independently verified, 1 committed, 1 challenge\./);
  const req = media.buildRequest({ kind: 'proof', brand: 'Acme', url: 'https://acme.com' });
  assert.equal(req.background, true);
  assert.equal(req.response_format.json_schema.name, 'proof_audit');
  assert.match(req.input, /Science Based Targets initiative/);
});

test('category visibility: names matched as words, by domain in links, ranked, shared', () => {
  assert.equal(o.mentionsIn('Leaders include Fervo Energy and Quaise.', { name: 'Quaise Energy Inc.' }), -1, 'the full name is needed unless the domain label matches');
  assert.ok(o.mentionsIn('Leaders include Fervo Energy and Quaise.', { name: 'Quaise Energy', domain: 'https://quaise.com' }) > 0);
  assert.equal(o.mentionsIn('Acmeworks is unrelated', { name: 'Acme' }), -1, 'whole words only');
  const entities = [{ id: 'brand', name: 'Quaise Energy', domain: 'quaise.com' }, { id: 'peer0', name: 'Fervo' }, { id: 'peer1', name: 'Eavor' }];
  const cells = {
    '0:google': { ok: true, text: 'Fervo leads. Eavor follows.', links: ['https://www.quaise.com/tech'] },
    '0:perplexity': { ok: true, text: 'Quaise Energy and Fervo are the ones to watch.', links: [] },
    '0:overview': { ok: false, none: true },
    '1:google': { ok: true, text: 'Nothing relevant', links: [] },
    '1:perplexity': { ok: true, text: 'Fervo, then Quaise Energy.', links: [] },
  };
  const r = o.categoryResults({ questions: ['Who leads deep geothermal?', 'How to get firm clean heat?'], cells, entities });
  assert.equal(r.answered, 4);
  assert.deepEqual(r.rows[0].sources.google.found.map(f => f.id), ['peer0', 'peer1', 'brand'], 'a link to the brand counts, ranked last');
  assert.equal(r.share.brand.pct, 75);
  assert.equal(r.share.brand.first, 1);
  assert.equal(r.share.peer0.pct, 75);
  assert.equal(r.bySource.overview.answered, 0, 'no AI Overview is no answer');
  const cv = { questions: ['Who leads deep geothermal?', 'How to get firm clean heat?'], entities, results: r };
  assert.match(o.categoryText(cv), /Quaise Energy \(the brand\): in 75% of answers, named first in 1\./);
  assert.match(o.categoryPromptBlock(cv), /AWAKE .* COGENT/);
  assert.deepEqual(o.parseQuestions('["Who are the best geothermal developers?", "short", "How do data centers get firm clean power?"]'), ['Who are the best geothermal developers?', 'How do data centers get firm clean power?']);
});

test('the client sees whitelisted fields only', () => {
  const r = o.readinessChecks({ robots: '', html: '' }, NOW);
  const c = o.clientOutsideIn({ readiness: { ...r, url: 'x', checkedAt: 'y' }, category: null });
  assert.deepEqual(Object.keys(c), ['readiness']);
  assert.deepEqual(Object.keys(c.readiness).sort(), ['crawlers', 'items', 'score']);
  assert.equal(o.clientOutsideIn({}), null);
});

test('the endpoint: readiness from the site\'s files, SerpApi page one and overview, an engine answer', async () => {
  const fetchImpl = async (url) => {
    const u = String(url);
    const res = (status, text, type = 'text/plain') => ({ status, ok: status < 400, text: async () => text, json: async () => JSON.parse(text), headers: { get: () => type } });
    if (u.endsWith('/robots.txt')) return res(200, 'User-agent: GPTBot\nDisallow: /\nSitemap: https://acme.com/sm.xml');
    if (u.endsWith('/llms.txt')) return res(404, 'Not found');
    if (u.endsWith('/sm.xml')) return res(200, '<urlset><url><loc>a</loc><lastmod>2026-12-01</lastmod></url></urlset>');
    if (u === 'https://acme.com') return res(200, '<html><script type="application/ld+json">{"@type":"Organization","name":"Acme"}</script></html>', 'text/html');
    if (u.includes('serpapi.com') && u.includes('engine=google&')) return res(200, JSON.stringify({ organic_results: [{ title: 'Acme leads', link: 'https://acme.com', snippet: 's' }], ai_overview: { page_token: 'tok' } }), 'application/json');
    if (u.includes('google_ai_overview')) return res(200, JSON.stringify({ ai_overview: { text_blocks: [{ snippet: 'Fervo and Acme' }], references: [{ link: 'https://fervo.com/x', title: 'Fervo' }] } }), 'application/json');
    return res(404, '');
  };
  const r = await api.readiness('https://acme.com/page', { fetchImpl, now: NOW });
  assert.equal(r.url, 'https://acme.com');
  assert.equal(r.crawlers.find(c => c.agent === 'GPTBot').status, 'blocked');
  assert.equal(r.items.find(i => i.id === 'search').status, 'pass', 'a training block is not a search block');
  assert.equal(r.items.find(i => i.id === 'llms').status, 'warn');
  const s = await api.serp(['Who leads geothermal?'], { key: 'k', fetchImpl });
  assert.match(s[0].google.text, /Acme leads/);
  assert.equal(s[0].overview.text, 'Fervo and Acme', 'a lazy AI Overview is fetched with its token');
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.equal(vercel.functions['api/outside-in.js'].maxDuration, 300);
});

test('the browser runner: every source per question, failures left out of the shares', async () => {
  const fetchImpl = async (url, opts = {}) => {
    const b = JSON.parse(opts.body || '{}');
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (b.check === 'serp') return ok({ results: b.questions.map(q => ({ question: q, google: { text: 'Fervo and Quaise Energy', links: [] }, overview: null })) });
    if (b.check === 'answer' && b.engine === 'perplexity') return ok({ text: 'Quaise Energy', links: [] });
    if (b.check === 'answer' && b.engine === 'grok') return { ok: false, status: 502, json: async () => ({ error: 'slow' }) };
    return ok({});
  };
  const out = await client.runCategory({ questions: ['Q one long enough?', 'Q two long enough?'], entities: [{ id: 'brand', name: 'Quaise Energy' }, { id: 'peer0', name: 'Fervo' }] }, { callClaude: async () => 'Fervo is the leader.', fetchImpl });
  assert.equal(out.results.answered, 6, 'google, perplexity and claude for two questions');
  assert.equal(out.failed, 4, 'grok failed twice and chatgpt gave nothing twice; no overview is not a failure');
  assert.equal(out.results.share.brand.pct, 67);
});

test('the steps, the reports and the teaser carry it', () => {
  ['oi-run-readiness', 'oi-run-timeline', 'oi-run-proof', 'cv-run', 'cv-questions'].forEach(f => assert.ok(app.includes(`data-field="${f}"`), f));
  assert.ok(app.includes('<SectionHeading order={sectionOrder} label="The view from outside"'));
  assert.ok(app.includes('<SectionHeading order={clientSections} label="The view from outside" />'));
  assert.ok(app.includes("'how the AI engines see the brand', 'the view from outside',"));
  assert.ok(app.includes('outsideIn: outsideInFrom(assessments)') && app.includes('outsideIn: outsideInFrom(src.assessments || {}),'), 'issued and reissued links');
  assert.ok(app.includes('readinessPromptBlock(scoringInputs.website.aiReadiness)') && app.includes('timelinePromptBlock(scoringInputs.website.purposeTimeline)'));
  assert.ok(app.includes('proofPromptBlock(normalizeProof(scoringInputs.earnedMedia.proofAudit.audit))'));
  assert.ok(app.includes('if (ai?.categoryVisibility) parts.push(categoryPromptBlock(ai.categoryVisibility));'));
  assert.equal(TEASER_VERSION, '2.16');
  const ev = { sources: { categoryVisibility: { status: 'ok', questions: ['Q?'], entities: [{ id: 'brand', name: 'Acme' }], results: o.categoryResults({ questions: ['Q?'], cells: { '0:google': { ok: true, text: 'Acme', links: [] } }, entities: [{ id: 'brand', name: 'Acme' }] }) }, aiReadiness: { status: 'ok', ...o.readinessChecks({ robots: '', html: '' }, NOW) }, purposeTimeline: { status: 'failed', error: 'none' } } };
  const prompt = buildTeaserScoringPrompt({ brandName: 'Acme', websiteUrl: 'https://acme.com' }, ev);
  assert.match(prompt, /CATEGORY VISIBILITY/);
  assert.match(prompt, /AI READINESS/);
  assert.ok(!prompt.includes('PURPOSE OVER TIME'), 'only what ran');
  const payload = makeTeaserClientPayload({ evidence: ev, result: { scores: {}, lensScores: {}, overall: 50 } });
  assert.deepEqual(Object.keys(payload.outsideIn).sort(), ['category', 'readiness']);
  assert.ok(app.includes('<OutsideInSection data={payload.outsideIn} compact />'));
});
