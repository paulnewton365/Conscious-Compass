// v5.11.0: the Impact Voice Index (framework 2.20, version IVI-1). Eight tests
// from the Impact Leaders thesis, rolled into the four foundations (Trust 10,
// the others 30), measured where it can be, and moving each attribute by up
// to 5 points in code. Automatic in the teaser; a Recommended check in the
// full assessment, with lookups only there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as iv from '../src/lib/impactVoice.js';
import { gatherImpact, gatherNews, findReport, runImpactVoice, archiveFrom } from '../src/lib/impactVoiceClient.js';
import { startAudit, JOBS } from '../api/copy-audit.js';
import { newsBetween } from '../api/outside-in.js';
import { readSections } from '../src/lib/readSections.js';
import { ATTRIBUTES, FRAMEWORK_VERSION } from '../src/data/rubric.js';

const PAGES = [
  { url: 'https://acme.com', area: 'home', text: 'Acme Heat makes industrial heat pumps for food plants. Our heat pumps cut process emissions by 70 percent, verified by TUV. We help dairies lower energy bills and carbon emissions together.' },
  { url: 'https://acme.com/products', area: 'products', text: 'The HP-150 reaches 150C for breweries and dairies across the Midwest.' },
  { url: 'https://acme.com/sustainability', area: 'sustainability', text: 'We must comply with Scope 3 disclosure requirements under CSRD and TCFD, and our materiality assessment identifies GHG abatement as a key obligation. We missed our 2025 waste target, and we are honest about why. Our net zero pathway sets a baseline year of 2019 and a science-based target for 2030. We are pioneering electrified heat to build a cleaner future for food makers.' },
];
const judgedRaw = (sentences, over = {}) => ({
  summary: 'S', tags: sentences.map(x => ({ n: x.n, frame: x.n % 2 ? 'innovation' : 'obligation', benefit: x.n % 3 === 0 })), audience: 'insiders', audienceWhy: '',
  commercialStory: 'c', impactStory: 'i', alignment: 6, alignmentWhy: '', progress: 'strong', voice: 'quiet', progressWhy: '',
  scars: { datedTargets: true, progressReported: true, candour: 'some', candourQuote: 'We missed our 2025 waste target', consistency: 7, consistencyNote: '' },
  growth: { valueLink: 'some', valueQuote: 'an invented line that is nowhere', quantifiedProof: true, proofQuote: 'cut process emissions by 70 percent' },
  engines: [{ engine: 'ChatGPT', namesSpecific: false, connectsToOffer: false, note: '' }, { engine: 'Gemini', namesSpecific: true, connectsToOffer: true, note: 'not asked' }],
  newsTone: 'mixed', verification: [{ scheme: 'SBTi', status: 'Validated', url: 'https://sciencebasedtargets.org/x' }, { scheme: 'CDP', status: 'A-', url: 'not a url' }],
  recognition: [], investor: { mentioned: 'unknown', note: '', url: '' }, gaps: ['g1'], recommendations: [{ title: 'T', detail: 'D' }], ...over,
});
const sentences = iv.impactSentences(PAGES);
const material = PAGES.map(p => p.text).join(' ');

test('weights: 100 in all, Trust 10 and the other three foundations 30 each', () => {
  assert.equal(iv.TESTS.reduce((t, x) => t + x.weight, 0), 100);
  const by = (f) => iv.TESTS.filter(t => t.foundation === f).reduce((t, x) => t + x.weight, 0);
  assert.deepEqual(iv.FOUNDATIONS.map(f => by(f.id)), [30, 30, 10, 30]);
  assert.ok(iv.TESTS.find(t => t.id === 'scars').weight <= 10, 'candour and verification stay at a tenth or less');
  assert.deepEqual(Object.keys(iv.ATTRIBUTE_TESTS).sort(), ATTRIBUTES.map(a => a.id).sort());
  assert.equal(iv.IMPACT_NAME, 'Impact Voice Index');
  assert.equal(FRAMEWORK_VERSION, '2.20');
});

test('measures from the pages: impact sentences, reading level, jargon, ladder and framing', () => {
  assert.equal(sentences.length, 6);
  assert.ok(sentences.every(s => iv.IMPACT_RE.test(s.text)));
  const pm = iv.pageMeasures(PAGES, sentences);
  assert.equal(pm.pagesWithImpact, 2);
  assert.deepEqual(pm.ladder.map(l => [l.area, l.proof]), [['home', true], ['products', false]]);
  assert.ok(pm.jargonPer1000 > 50, 'disclosure language is jargon-dense');
  assert.ok(iv.readingGrade('The cat sat. The dog ran fast. We like the sun and the sea and the sand here today.') < 6);
  assert.equal(iv.readingGrade('Too short.'), null);
  assert.equal(iv.jargonRate('scope 3 materiality'), null, 'too little text counts neither way');
  assert.equal(iv.trendChange([{ yearsAgo: 0, value: 4 }, { yearsAgo: 3, value: 8 }]), -0.5);
  assert.equal(iv.trendChange([{ yearsAgo: 0, value: 4 }]), null);
  assert.equal(iv.impactDensity('short'), null);
});

test('the ChatGPT pass: strict schema, quotes checked, engines limited to those asked, sources must be links', () => {
  const strict = (s) => {
    if (s.type === 'object') { assert.equal(s.additionalProperties, false); assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(strict); }
    if (s.type === 'array') strict(s.items);
  };
  strict(iv.IMPACT_SCHEMA);
  const j = iv.normalizeImpact(JSON.stringify(judgedRaw(sentences)), { material, sentences, engines: [{ name: 'ChatGPT', text: 'x' }] });
  assert.equal(j.scars.candourQuote, 'We missed our 2025 waste target');
  assert.equal(j.growth.valueQuote, '', 'an invented quote is dropped');
  assert.equal(j.growth.proofQuote, 'cut process emissions by 70 percent');
  assert.deepEqual(j.engines.map(e => e.engine), ['ChatGPT'], 'an engine that was not asked is dropped');
  assert.deepEqual(j.verification.map(v => v.scheme), ['SBTi']);
  assert.equal(iv.normalizeImpact('not json'), null);
  const quick = iv.impactBrief({ brand: 'Acme', url: 'https://acme.com', sentences, pages: PAGES, engines: [], full: false });
  assert.match(quick, /Do not search the web\./);
  assert.match(iv.impactBrief({ brand: 'Acme', url: 'https://acme.com', sentences, pages: PAGES, engines: [], full: true }), /search the web for SBTi validated targets/);
  assert.match(quick, /1\. Our heat pumps cut process emissions/);
});

const build = (over = {}, { full = false, news, archive, greenClaims } = {}) => {
  const judged = iv.normalizeImpact(JSON.stringify(judgedRaw(sentences, over)), { material, sentences, engines: [{ name: 'ChatGPT', text: 'x' }] });
  return iv.buildImpactVoice({ gathered: { pageM: iv.pageMeasures(PAGES, sentences), sentences, news, archive, greenClaims }, judged, full });
};

test('scoring: levels, the roll-up, missing data spread, and going quiet', () => {
  const r = build({}, { news: { items: Array(10).fill({ title: 'Acme wins order' }), byYear: [{ yearsAgo: 0, total: 10, impact: 1 }, { yearsAgo: 1, total: 10, impact: 1 }, { yearsAgo: 2, total: 10, impact: 4 }], impactItems: [{ source: 'A', title: 'x' }, { source: 'B', title: 'y' }] }, archive: [{ yearsAgo: 0, label: 'Today', density: 4 }, { yearsAgo: 3, label: '3 years ago', density: 8 }], greenClaims: { counts: { high: 1 } } });
  assert.equal(r.version, 'IVI-1');
  assert.ok(r.index >= 0 && r.index <= 100);
  assert.equal(r.grade, iv.gradeOf(r.index));
  assert.equal(r.band, iv.bandOf(r.index));
  assert.ok(r.tests.every(t => t.score == null ? t.grade === null : /^[A-E]$/.test(t.grade)), 'tests show a plain letter');
  assert.equal(r.tests.length, 8);
  assert.equal(r.goingQuiet, true, 'a fall of 30% or more with strong progress');
  assert.deepEqual(r.verdict, { label: 'Whispering', meaning: 'Real progress, told too quietly to move anyone.' });
  const scars = r.tests.find(t => t.id === 'scars');
  assert.ok(scars.measures.find(m => m.label === 'External verification found').na, 'the quick pass makes no verification lookup');
  assert.equal(scars.measures.find(m => m.label === 'Green claims risk').points, 10, 'one high-risk claim costs 5 of 15');
  // No archive and no news: the quiet test is not measured and its weight is spread.
  const bare = build();
  assert.equal(bare.tests.find(t => t.id === 'quiet').score, null);
  assert.equal(bare.goingQuiet, false);
  assert.ok(bare.index != null);
  // Full: verification counts.
  const full = build({}, { full: true });
  assert.equal(full.tests.find(t => t.id === 'scars').measures.find(m => m.label === 'External verification found').value, '1');
  // Nothing published on impact scores low on visibility rather than spreading it away.
  const silent = iv.scoreImpact({ pageM: iv.pageMeasures(PAGES, []), judged: null });
  assert.equal(silent.tests.find(t => t.id === 'visible').score, 0);
  assert.deepEqual([95, 87, 82, 77, 72, 67, 62, 57, 52, 47, 42, 37, 20].map(iv.gradeOf), ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'E']);
  assert.deepEqual([80, 65, 50, 35, 34].map(iv.bandOf), ['great', 'good', 'satisfactory', 'issue', 'fail']);
  assert.equal(iv.bandWord('fail'), 'Fail');
  assert.equal(iv.bandWord('fail', { client: true }), 'Needs urgent attention');
  assert.equal(iv.bandWord('satisfactory', { client: true }), 'Satisfactory');
});

test('the attribute adjustment: (average - 50) / 10, never more than 5, gated by the framework', () => {
  const mk = (n) => ({ tests: iv.TESTS.map(t => ({ id: t.id, score: n })) });
  assert.ok(Object.values(iv.impactAdjustments(mk(72))).every(v => v === 2), '72 gains 2');
  assert.ok(Object.values(iv.impactAdjustments(mk(30))).every(v => v === -2), '30 loses 2');
  assert.ok(Object.values(iv.impactAdjustments(mk(100))).every(v => v === 5));
  assert.ok(Object.values(iv.impactAdjustments(mk(0))).every(v => v === -5));
  const scores = Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 98 }]));
  const out = iv.applyImpactVoice(scores, mk(100), '2.20');
  assert.ok(ATTRIBUTES.every(a => out[a.id].score === 100 && out[a.id].impactVoiceApplied === 2), 'capped at 100');
  assert.equal(out.impactVoice.version, 'IVI-1');
  assert.equal(iv.applyImpactVoice(scores, mk(100), '2.19'), scores, 'earlier frameworks are untouched');
  assert.equal(iv.applyImpactVoice(scores, null, '2.20'), scores, 'no index, nothing moves');
  assert.equal(iv.impactAdjustments(null), null);
});

test('prompt block, text and client view', () => {
  const r = build();
  const block = iv.impactPromptBlock(r);
  assert.match(block, /^IMPACT VOICE INDEX \(IVI-1\)/);
  assert.match(block, /Show your scars \(10 points\)/);
  assert.match(block, /do not adjust a score for the index itself/);
  assert.equal(iv.impactPromptBlock(null), '');
  assert.match(iv.impactText(r), /^Impact Voice Index grade [A-E][+-]? \(/);
  assert.ok(!/\d+\/100/.test(iv.impactText(r)), 'client text carries the grade, not a second score out of 100');
  assert.match(block, /grade [A-E][+-]? \(\d+\/100/);
  const c = iv.clientImpactVoice(r, { shifts: [{ id: 'trust', name: 'Trust', delta: 1 }] });
  assert.equal(c.grade, r.grade);
  assert.deepEqual(c.foundationShifts, [{ id: 'trust', name: 'Trust', delta: 1 }]);
  ['index', 'foundations', 'found', 'model', 'full', 'ranAt', 'report', 'engines', 'investor', 'progressWhy', 'audienceWhy', 'alignmentWhy'].forEach(k => assert.ok(!(k in c), k));
  assert.equal(iv.clientImpactVoice(null), null);
});

test('the job: the impact kind sends the index schema, without search in the quick pass and with it in the full one', async () => {
  const sent = [];
  const fetchImpl = async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ id: 'resp_1', model: 'm' }) }; };
  await startAudit('B', { env: { OPENAI_API_KEY: 'k' }, fetchImpl, kind: 'impact' });
  await startAudit('B', { env: { OPENAI_API_KEY: 'k' }, fetchImpl, kind: 'impact-full' });
  await startAudit('B', { env: { OPENAI_API_KEY: 'k' }, fetchImpl });
  assert.equal(sent[0].text.format.name, 'impact_voice_index');
  assert.equal(sent[0].tools, undefined);
  assert.deepEqual(sent[1].tools, [{ type: 'web_search' }]);
  assert.equal(sent[2].text.format.name, 'corporate_brand_audit', 'the copy audit is unchanged');
  assert.equal(JOBS.impact.schema, iv.IMPACT_SCHEMA);
});

test('news between two dates, through SerpApi', async () => {
  let url = '';
  const out = await newsBetween('"Acme"', { fromDays: 730, toDays: 365, key: 'k', now: new Date('2026-12-16T12:00:00Z'), fetchImpl: async (u) => { url = u; return { ok: true, json: async () => ({ news_results: [{ title: 'Acme cuts emissions', source: { name: 'Trade' }, link: 'https://t.com/a', date: 'x' }] }) }; } });
  assert.match(decodeURIComponent(url), /tbm=nws/);
  assert.match(decodeURIComponent(url), /cd_min:12\/16\/2024,cd_max:12\/16\/2025/);
  assert.deepEqual(out.items.map(i => i.source), ['Trade']);
  assert.ok((await newsBetween('x', { fromDays: 10, key: '' })).notConfigured);
});

test('gathering: pages, the report, news by year, engines and the archive, then the whole run', async () => {
  const calls = [];
  const fetchImpl = async (u, o) => {
    const body = o?.body ? JSON.parse(o.body) : null;
    calls.push(body?.check || body?.action || u);
    const json = (b) => ({ ok: true, status: 200, json: async () => b });
    if (String(u).startsWith('/api/scrape')) {
      const q = new URL(u, 'https://x.test').searchParams;
      if (q.get('sitemap') === '1') return json({ urls: ['https://acme.com/products', 'https://acme.com/sustainability'] });
      const url = q.get('url');
      if (url.endsWith('.pdf')) return json({ text: `Sustainability report. ${'We cut emissions by 40 percent against our 2019 baseline and missed our water target. '.repeat(20)}` });
      const page = PAGES.find(p => p.url === url.replace(/\/$/, '')) || PAGES[0];
      return json({ text: page.text, readable: page.text, links: [{ url: 'https://acme.com/sustainability', text: 'Sustainability' }, { url: 'https://acme.com/files/impact-report-2025.pdf', text: 'Impact report' }] });
    }
    if (body?.check === 'news') return json({ items: Array.from({ length: 8 }, (_, i) => ({ title: i < 2 ? 'Acme cuts emissions' : 'Acme wins order', source: `S${i}`, link: `https://n.com/${body.fromDays}/${i}${body.q.includes('sustainability') ? 'i' : ''}` })) });
    if (body?.check === 'answer') return json({ text: `${body.engine} says Acme makes heat pumps and cuts emissions.` });
    if (body?.check === 'wayback') return json({ points: [{ label: 'Today', text: `HOMEPAGE ${'We make heat pumps that cut carbon emissions for food plants. '.repeat(10)}` }, { label: '3 years ago', text: `HOMEPAGE ${'We make heat pumps that cut carbon emissions. Our climate pledge matters. '.repeat(10)}` }] });
    if (body?.action === 'start') { assert.equal(body.kind, 'impact'); assert.match(body.brief, /Do not search the web/); return json({ id: 'resp_9', model: 'm' }); }
    if (body?.action === 'status') return json({ status: 'completed', text: JSON.stringify(judgedRaw(sentences)), model: 'm' });
    return json({});
  };
  const g = await gatherImpact({ brand: 'Acme', websiteUrl: 'acme.com' }, { fetchImpl });
  assert.ok(g.report?.url.endsWith('.pdf'), 'the report is found and read');
  assert.equal(g.found.report, true);
  assert.deepEqual(g.news.byYear.map(y => y.yearsAgo), [0, 1, 2]);
  assert.ok(g.news.impactItems.length >= 2);
  assert.deepEqual(g.engines.map(e => e.name), ['ChatGPT', 'Perplexity', 'Grok']);
  assert.equal(g.archive.length, 2);
  const out = await runImpactVoice({ brand: 'Acme', websiteUrl: 'acme.com' }, { fetchImpl, sleep: async () => {} });
  assert.ok(out.impactVoice?.tests?.length === 8, out.error);
  assert.deepEqual(archiveFrom([{ label: '2 years ago', text: '' }]).map(p => [p.yearsAgo, p.density]), [[2, null]]);
  const nf = await gatherNews('Acme', { fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ error: 'no key', notConfigured: true }) }) });
  assert.ok(nf.error);
  const rep = await findReport('https://acme.com', null, { fetchImpl: async () => ({ ok: true, json: async () => ({ links: [{ url: 'https://acme-impact.org/story', text: 'Our sustainability story' }] }) }) });
  assert.equal(rep.otherHost, true, 'impact on a separate site');
});

test('the shared report sections carry the index in place of the narrative', () => {
  const r = build();
  const secs = readSections({ impactVoice: r, thesis: { summary: 'old', tenets: [] } });
  assert.deepEqual(secs.map(s => s.title), ['Impact Voice Index']);
  assert.ok(secs[0].items.some(i => i.k === 'verdict'));
  assert.equal(readSections({ thesis: { summary: 'old', tenets: [] } })[0].title, 'Sustainability narrative', 'older assessments keep the narrative');
});

test('the report draft swaps the sustainability page for two Impact Voice pages', async () => {
  const m = await import('../src/lib/reportDraft.js');
  const r = build();
  const input = { brandName: 'Acme', overall: 57, scores: iv.applyImpactVoice(Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])), r, '2.20'), impactVoice: r, sustainability: { present: true, summary: 's', tenets: {} } };
  const html = m.draftHtml({ input, draft: m.normalizeDraft('{}', input) });
  ['How your impact story is heard.', 'Where your impact story breaks through, and where it stalls.', 'Impact Voice Index', 'The missing middle', 'How your impact story moved your foundations', `>${r.grade}<`].forEach(x => assert.ok(html.includes(x), x));
  assert.ok(!html.includes('How you tell your sustainability story.'));
  assert.equal((html.match(/<section class="pg"/g) || []).length, 11);
  assert.match(m.draftPrompt(input), /THE IMPACT VOICE INDEX\nImpact Voice Index grade [A-E]/);
});

test('the app: automatic in the teaser, a check in the Website step, in scoring and every report', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const teaser = readFileSync(new URL('../src/lib/teaser.js', import.meta.url), 'utf8');
  assert.ok(app.includes('runImpactVoice: async (inp, { greenClaims }) =>'), 'teaser runner');
  assert.ok(teaser.includes("{ id: 'impactVoice', label: 'Impact Voice Index' }"));
  assert.ok(teaser.includes('applyImpactVoice(parseTeaserScoring(raw), iv, FRAMEWORK_VERSION)'), 'teaser scores move');
  assert.ok(app.includes('data-field="iv-run"') && app.includes("startImpactJob({ brand: project.brandName, url: project.websiteUrl"), 'Website step check');
  assert.ok(app.includes('if (assessmentData.impactVoiceJob?.id && !ivBusy) waitIv(assessmentData.impactVoiceJob);'), 'a running job resumes');
  assert.ok(app.includes('scoringInputs.website?.impactVoice, FRAMEWORK_VERSION);'), 'full scores move');
  assert.ok(app.includes('${scoringInputs.website?.impactVoice ? `\\n${impactPromptBlock(scoringInputs.website.impactVoice)}'), 'scoring prompt');
  assert.ok(app.includes('impactVoice: impactVoice ? clientImpactVoice(impactVoice, { shifts: scores?.impactVoice?.foundationShifts || null }) : null,'), 'client link');
  assert.ok(app.includes('<ImpactVoicePanel v={payload.impactVoice} client />'), 'clients see client wording');
  assert.ok(app.includes('impactVoice: assessments.website?.impactVoice || null });'), 'client link payload');
  assert.ok(app.includes("assessments.website?.impactVoice?.tests ? IMPACT_NAME : 'Sustainability narrative'"), 'report section');
  assert.ok(app.includes('impactVoice: assessments.website?.impactVoice ? { ...assessments.website.impactVoice, foundationShifts: scores?.impactVoice?.foundationShifts || null } : null });'), 'Word report');
  assert.ok(app.includes('impactVoice: assessments.website?.impactVoice || null,'), 'report draft');
});

test('v5.11.1: grades, and the foundations shown as what moved rather than totals', async () => {
  const mk = (n) => ({ tests: iv.TESTS.map(t => ({ id: t.id, score: n })) });
  const scores = Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 60 }]));
  const up = iv.applyImpactVoice(scores, mk(100), '2.20');
  const shifts = up.impactVoice.foundationShifts;
  assert.deepEqual(shifts.map(f => f.id), ['relevance', 'authenticity', 'trust', 'reputation']);
  assert.ok(shifts.every(f => f.delta === 5 && f.before === 60 && f.after === 65), 'every attribute +5 moves every foundation +5');
  assert.ok(iv.applyImpactVoice(scores, mk(50), '2.20').impactVoice.foundationShifts.every(f => f.delta === 0));
  assert.equal(iv.foundationShifts({ AWAKE: { score: 1 } }), null);
  assert.deepEqual([3, -2, 0, null].map(iv.shiftWord), ['+3', '−2', '0', '-']);
  const r = build();
  const secs = readSections({ impactVoice: { ...r, foundationShifts: shifts } });
  const items = secs[0].items;
  assert.equal(items[0].figure, r.grade);
  assert.ok(items.some(i => i.k === 'figures' && i.cells.every(c => c.n === '+5')));
  assert.ok(!items.some(i => i.k === 'bar'), 'no foundation totals');
  assert.deepEqual(items.filter(i => i.k === 'subhead').map(i => i.kicker).slice(2, 6), ['Relevance', 'Authenticity', 'Trust', 'Reputation']);
});

test('v5.11.2: the draft counts its checks and sources from one list', async () => {
  const { EVIDENCE_CHECKS, LIVE_SOURCES, CHECK_COUNTS } = await import('../src/data/evidenceChecks.js');
  assert.equal(new Set(EVIDENCE_CHECKS.map(c => c.id)).size, EVIDENCE_CHECKS.length, 'ids unique');
  assert.ok(EVIDENCE_CHECKS.some(c => c.id === 'impact-voice') && EVIDENCE_CHECKS.some(c => c.id === 'copy-audit'));
  assert.equal(CHECK_COUNTS.checks, EVIDENCE_CHECKS.length);
  assert.equal(CHECK_COUNTS.sources, LIVE_SOURCES.length);
  assert.ok(CHECK_COUNTS.automatic < CHECK_COUNTS.checks);
  const m = await import('../src/lib/reportDraft.js');
  const input = { brandName: 'Acme', overall: 57, scores: Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])) };
  const html = m.draftHtml({ input, draft: m.normalizeDraft('{}', input) });
  assert.ok(html.includes(`<span class="proof-n">${CHECK_COUNTS.checks}</span><span class="proof-l">evidence checks</span>`));
  assert.ok(html.includes(`<span class="proof-n">${CHECK_COUNTS.sources}</span><span class="proof-l">live data sources</span>`));
});

test('v5.12.0: refreshing a past assessment keeps the scores from before', () => {
  const old = Object.fromEntries(ATTRIBUTES.map((a, i) => [a.id, { score: 50 + i }]));
  old.frameworkVersion = '2.19';
  assert.equal(iv.needsImpactRefresh(old), true);
  assert.equal(iv.needsImpactRefresh(null), false);
  const snap = iv.scoreSnapshot(old, 'T');
  assert.equal(snap.overall, Math.round(ATTRIBUTES.reduce((t, a, i) => t + 50 + i, 0) / ATTRIBUTES.length));
  assert.equal(snap.frameworkVersion, '2.19');
  // After: every attribute +2, the first +3 of which the index gave 3.
  const after = Object.fromEntries(ATTRIBUTES.map((a, i) => [a.id, { score: 52 + i + (i === 0 ? 1 : 0), impactVoiceApplied: i === 0 ? 3 : 0 }]));
  Object.assign(after, { frameworkVersion: FRAMEWORK_VERSION, impactVoice: { index: 70 }, impactRefresh: { at: 'T', before: snap } });
  assert.equal(iv.needsImpactRefresh(after), false);
  const d = iv.impactRefreshDiff(after);
  assert.equal(d.attributes[0].change, 3);
  assert.equal(d.attributes[0].fromIndex, 3);
  assert.equal(d.attributes[1].change, 2);
  assert.equal(d.attributes[1].fromIndex, 0);
  assert.equal(d.frameworkBefore, '2.19');
  assert.equal(d.grade, iv.gradeOf(70));
  assert.equal(iv.impactRefreshDiff({ ...after, impactRefresh: undefined }), null);
});
