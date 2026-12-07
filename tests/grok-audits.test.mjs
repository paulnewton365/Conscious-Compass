// Grok X audits (v4.24.0): the X conversation on the social step, social
// pickup on the earned step, claims versus conversation on the website step,
// and an X pulse plus a Perplexity coverage snapshot on the teaser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as g from '../src/lib/grokAudits.js';
import * as api from '../api/grok.js';
import * as media from '../api/media-audit.js';
import * as q from '../src/lib/assessmentQuality.js';
import { gatherEvidence, buildTeaserScoringPrompt, makeTeaserClientPayload, TEASER_VERSION } from '../src/lib/teaser.js';
import { reportData, xPulseLine } from '../src/lib/teaserReport.js';
import { versionAtLeast } from '../src/data/rubric.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const NOW = new Date('2026-12-01T12:00:00Z');

const SOCIAL = {
  summary: ['Customers praise install speed — but billing draws complaints.', 'The brand never replies to questions.'],
  scorecard: [
    { dimension: 'Conversation volume', score: 6, justification: 'About 80 posts a month.', example: 'https://x.com/a/status/1' },
    { dimension: 'Sentiment', score: 5, justification: 'Mixed.', example: '' },
    { dimension: 'Influential voices', score: 7, justification: 'Two trade reporters.', example: 'https://x.com/b/status/2' },
    { dimension: 'Brand responsiveness', score: 2, justification: 'No replies seen.', example: '' },
  ],
  volume: { level: 'moderate', postsRead: 96, note: 'Spikes around the funding news.' },
  sentiment: { positive: 40, neutral: 35, negative: 20, mixed: 5 },
  voices: [{ handle: '@tradeReporter', role: 'journalist', stance: 'positive', note: 'Covered the launch.', url: 'https://x.com/b/status/2' }],
  praise: ['Fast installs'],
  complaints: ['Billing errors'],
  brandReplies: { level: 'none', note: 'The account only broadcasts.' },
  pickup: [], shareOfConversation: { brandShare: 0, peers: [], note: '' }, claims: [], limitations: ['Private accounts are not visible.'],
};

test('prompts: the 90 day window, the cap on posts, Setup competitors and the coverage to check', () => {
  const input = { brand: 'Quaise Energy', url: 'https://quaise.com', context: 'Key competitors: Fervo, Eavor\nPrimary audiences: utilities', social: { xUrl: 'https://x.com/QuaiseEnergy' } };
  const s = g.grokPrompt('social', input, NOW);
  assert.match(s, /from 2026-09-02 to 2026-12-01 \(the last 90 days\)/);
  assert.match(s, /Read no more than 100 posts/);
  assert.match(s, /https:\/\/x\.com\/QuaiseEnergy/);
  assert.match(s, /Brand responsiveness/);
  assert.ok(!/[—–]/.test(s), 'no dashes');
  const e = g.grokPrompt('earned', { ...input, part: 'pickup', coverage: [{ title: 'Drilling to 20 km', outlet: 'Canary Media', url: 'https://canarymedia.com/x' }] }, NOW);
  assert.match(e, /Drilling to 20 km \(Canary Media\) https:\/\/canarymedia\.com\/x/);
  assert.match(e, /Read no more than 80 posts/);
  const sh = g.grokPrompt('earned', { ...input, part: 'share' }, NOW);
  assert.match(sh, /these competitors: Fervo, Eavor/);
  assert.match(sh, /Read no more than 60 posts/);
  assert.match(e, /do not|Never invent/);
  assert.match(g.grokPrompt('website', input, NOW), /Keep this light/);
  assert.match(g.grokPrompt('pulse', input, NOW), /Read no more than 40 posts/);
});

test('the request: X search over the window, web search, capped tool calls, structured output', () => {
  const r = api.buildGrokRequest({ kind: 'social', brand: 'Quaise' }, { now: NOW });
  assert.equal(r.model, 'grok-4.7');
  assert.deepEqual(r.tools[0], { type: 'x_search', from_date: '2026-09-02', to_date: '2026-12-01' });
  assert.deepEqual(r.tools[1], { type: 'web_search' });
  assert.equal(r.max_tool_calls, 6);
  assert.equal(r.text.format.type, 'json_schema');
  assert.equal(r.text.format.strict, true);
  const plain = api.buildGrokRequest({ kind: 'pulse', brand: 'Quaise' }, { now: NOW, structured: false });
  assert.equal(plain.text, undefined);
  assert.equal(plain.max_tool_calls, 3);
  assert.match(plain.input[1].content, /JSON object only/);
});

test('the answer is read with its citations, posts read and cost', () => {
  const body = { model: 'grok-4.7', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(SOCIAL), annotations: [{ url: 'https://x.com/a/status/1' }] }] }], citations: ['https://x.com/b/status/2'], usage: { cost_in_usd_ticks: 1234500000, server_side_tool_usage_details: { x_posts_fetched: 96 } } };
  const r = api.shapeGrokResult(body);
  assert.equal(r.status, 'completed');
  assert.deepEqual(r.citations, ['https://x.com/b/status/2', 'https://x.com/a/status/1']);
  assert.equal(r.postsFetched, 96);
  assert.equal(r.cost, 0.1235);
  assert.equal(api.shapeGrokResult({ output_text: 'no json here' }).status, 'failed');
});

test('the endpoint: signed in, key required, retries without the format when it is refused', async () => {
  process.env.SUPABASE_URL = 'https://sb.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  const res = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; r.end = () => r; r.setHeader = () => r; return r; };
  const sent = [];
  const fetchImpl = async (url, opts = {}) => {
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'u1' }) };
    if (String(url) === 'https://api.x.ai/v1/responses') {
      const b = JSON.parse(opts.body);
      sent.push(b);
      if (b.text) return { ok: false, status: 400, json: async () => ({ error: { message: 'response format not supported with tools' } }) };
      return { ok: true, status: 200, json: async () => ({ output_text: JSON.stringify(SOCIAL) }) };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  delete process.env.XAI_API_KEY;
  const none = res();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { ping: '1' } }, none, { fetchImpl });
  assert.equal(none.code, 503);
  assert.equal(none.body.notConfigured, true);
  process.env.XAI_API_KEY = 'xai';
  const bad = res();
  await api.default({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { kind: 'nope', brand: 'Q' } }, bad, { fetchImpl });
  assert.equal(bad.code, 400);
  const ok = res();
  await api.default({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { kind: 'social', brand: 'Quaise' } }, ok, { fetchImpl });
  assert.equal(ok.code, 200);
  assert.equal(ok.body.status, 'completed');
  assert.equal(sent.length, 2, 'asked again, in plain JSON');
  const anon = res();
  await api.default({ method: 'POST', headers: {}, body: { kind: 'social', brand: 'x' } }, anon, { fetchImpl });
  assert.equal(anon.code, 401);
  assert.equal(vercel.functions['api/grok.js'].maxDuration, 300);
  delete process.env.XAI_API_KEY;
});

test('the editable report: marked automated, no dashes, and corrections reach scoring', () => {
  const t = g.grokAuditText(SOCIAL, 'social', { ranAt: '2026-12-01T00:00:00Z', postsFetched: 96 });
  assert.ok(t.startsWith(g.GROK_AUDIT_PREFIX));
  assert.ok(q.isAutoText(t), 'the quality record reads it as automated');
  assert.ok(!/[—–]/.test(t));
  assert.match(t, /- Sentiment: 40% positive, 35% neutral, 20% negative, 5% mixed\./);
  assert.match(t, /The brand does not reply on X\./);
  const block = g.grokPromptBlock(SOCIAL, 'social');
  assert.match(block, /Influential voices 7\/10 \(evidence for AWAKE\)/);
  assert.match(block, /Sentiment 5\/10 \(evidence for REFLECTIVE, AWARE\)/);
  assert.match(block, /Count each finding once/);
  const edited = t.replace('- Brand responsiveness: 2/10. No replies seen.', '- Brand responsiveness: 6/10. It replies by DM; Grok missed it.');
  assert.match(g.grokPromptBlock(SOCIAL, 'social', edited), /Brand responsiveness 6\/10 \(evidence for AWARE\): It replies by DM; Grok missed it\./);
});

test('earned and website runs: pickup, share of X conversation and claims', () => {
  const raw = { ...SOCIAL, scorecard: [{ dimension: 'Coverage pickup on X', score: 4, justification: 'Two items shared.', example: '' }, { dimension: 'Quality of amplifiers', score: 3, justification: 'Mostly staff.', example: '' }, { dimension: 'Share of X conversation', score: 5, justification: 'Third of four.', example: '' }],
    pickup: [{ item: 'Drilling to 20 km', url: 'https://x.com/c/status/3', sharedBy: 'staff and one analyst', note: 'Low reach.' }],
    shareOfConversation: { brandShare: 22, peers: [{ name: 'Fervo', share: 50 }, { name: 'Eavor', share: 28 }], note: 'Post counts.' } };
  const t = g.grokAuditText(raw, 'earned', { brand: 'Quaise' });
  assert.match(t, /SHARE OF X CONVERSATION\n- Quaise: 22%\n- Fervo: 50%/);
  const b = g.grokPromptBlock(raw, 'earned');
  assert.match(b, /Quality of amplifiers 3\/10 \(evidence for INTENTIONAL\)/);
  assert.match(b, /the brand 22%, Fervo 50%, Eavor 28%/);
  const w = { ...SOCIAL, scorecard: [{ dimension: 'Claims borne out on X', score: 4, justification: 'One of three.', example: '' }], claims: [{ claim: 'Fastest installs', verdict: 'supported', evidence: 'Customers say so.', url: '' }, { claim: 'Carbon negative', verdict: 'contradicted', evidence: 'Critics dispute it.', url: 'https://x.com/d/status/4' }] };
  assert.match(g.grokAuditText(w, 'website'), /- Contradicted: Carbon negative\. Critics dispute it\./);
  assert.match(g.grokPromptBlock(w, 'website'), /Claims borne out on X 4\/10 \(evidence for INTENTIONAL, REFLECTIVE\)/);
  assert.deepEqual(g.coverageForGrok({ items: [{ title: 'A', origin: 'wire' }, { title: 'B', origin: 'independent' }] }).map(x => x.title), ['B', 'A']);
  assert.equal(g.normalizeGrokAudit({}, 'social'), null, 'nothing found is not an audit');
});

test('the steps: a row in each automated panel, a block, the analysis, scoring, readouts and the record', () => {
  for (const kind of ['website', 'social', 'earned']) assert.ok(app.includes(`<GrokAuditBlock kind="${kind}" ga={ga}`), kind);
  assert.ok(app.includes('Claims versus conversation, through Grok.'));
  assert.ok(app.includes('X conversation, through Grok.'));
  assert.ok(app.includes('Social pickup, through Grok.'));
  assert.ok(app.includes("grokPromptBlock(scoringInputs.website.grokAudit.audit, 'website', scoringInputs.website.grokContent)"));
  assert.ok(app.includes("grokPromptBlock(scoringInputs.social.grokAudit.audit, 'social', scoringInputs.social.grokContent)"));
  assert.ok(app.includes("grokPromptBlock(scoringInputs.earnedMedia.grokAudit.audit, 'earned', scoringInputs.earnedMedia.grokContent)"));
  assert.ok(app.includes('=== THE X CONVERSATION (Grok) ==='));
  assert.ok(app.includes('SOCIAL PICKUP ON X (Grok'));
  assert.ok(app.includes('CLAIMS VERSUS THE X CONVERSATION (Grok'));
  assert.ok(app.includes('X Conversation Audit (Grok)') && app.includes('Social Pickup on X (Grok)'));
  assert.deepEqual(q.stepSources('website').map(([n]) => n).slice(-1), ['Grok X check']);
  assert.deepEqual(q.stepSources('social').map(([n]) => n).slice(-1), ['Grok X conversation audit']);
  // One dark panel per step still.
  ['website-automated', 'social-automated', 'media-audit'].forEach(f => assert.ok(app.includes(`<section className="dc-panel-dark dc-action is-stacked" data-field="${f}">`)));
});

test('teaser: the X pulse and the coverage snapshot are optional, scored when present, and shown to the prospect', async () => {
  assert.ok(versionAtLeast(TEASER_VERSION, '2.10'));
  assert.ok(versionAtLeast(TEASER_VERSION, '2.9'), 'later than 2.9');
  const input = { brandName: 'Quaise', websiteUrl: 'https://quaise.com', businessModel: 'b2b' };
  const fetchImpl = async () => ({ ok: true, status: 200, text: async () => '<html><body>Quaise drills geothermal wells deep enough to reach supercritical heat anywhere.</body></html>', json: async () => ({}) });
  const callSearch = async () => 'A web-searched scan that found plenty to say about this brand and its channels.';
  const ev = await gatherEvidence(input, {
    fetchImpl, callSearch,
    runXPulse: async () => ({ status: 'ok', audit: { ...SOCIAL, scorecard: [] }, text: 'x', postsFetched: 40 }),
    runCoverage: async () => ({ status: 'failed', error: 'Perplexity is not set up (PERPLEXITY_API_KEY).' }),
  });
  assert.equal(ev.sources.xPulse.status, 'ok');
  assert.equal(ev.sources.coverageSnapshot.status, 'failed', 'a failure is kept, and the teaser goes on');
  const prompt = buildTeaserScoringPrompt(input, ev);
  assert.match(prompt, /X CONVERSATION PULSE \(Grok's X search over the last 90 days\):/);
  assert.ok(!prompt.includes('COVERAGE AND REPUTATION SNAPSHOT'), 'only when it ran');
  const withSnap = buildTeaserScoringPrompt(input, { ...ev, sources: { ...ev.sources, coverageSnapshot: { status: 'ok', text: 'Canary Media featured the drilling test in October.' } } });
  assert.match(withSnap, /COVERAGE AND REPUTATION SNAPSHOT \(Perplexity search with citations/);
  const rec = { brand_name: 'Quaise', website_url: 'https://quaise.com', evidence: ev, result: { scores: {}, lensScores: {}, overall: 50, frameworkVersion: '2.18' } };
  const payload = makeTeaserClientPayload(rec);
  assert.deepEqual(Object.keys(payload.xPulse).sort(), ['complaints', 'level', 'postsRead', 'praise', 'replies', 'sentiment', 'summary']);
  assert.ok(!JSON.stringify(payload.xPulse).includes('@tradeReporter'), 'no handles reach the prospect');
  assert.equal(makeTeaserClientPayload({ ...rec, evidence: { sources: {} } }).xPulse, null);
  const data = reportData(payload);
  assert.match(data.method, /a read of the conversation on X/);
  assert.match(xPulseLine(payload.xPulse), /^A steady conversation about the brand: 40% of posts positive/);
  assert.ok(app.includes('<XPulsePanel pulse={payload.xPulse} />'));
  assert.ok(app.includes('runXPulse: (inp) => teaserXPulse('));
  assert.ok(app.includes('runCoverage: (inp) => teaserCoverageSnapshot(inp)'));
});

test('the Perplexity snapshot: one quick cited Agent API search on the low preset, answered at once', async () => {
  const r = media.buildSnapshotRequest({ brand: 'Quaise', url: 'https://quaise.com' });
  assert.equal(r.preset, 'low');
  assert.equal(r.background, undefined, 'answered at once, not a background run');
  assert.equal(r.model, undefined);
  assert.match(r.input, /Never invent an article/);
  const body = { status: 'completed', output: [
    { type: 'search_results', results: [{ url: 'https://canarymedia.com/x', title: 'Drilling' }] },
    { type: 'message', content: [{ type: 'output_text', text: 'Canary Media featured the drilling test — in October, with analyst comment.', annotations: [{ url: 'https://other.com/y' }] }] },
  ] };
  const out = media.shapeSnapshot(body);
  assert.equal(out.status, 'completed');
  assert.ok(!/[—–]/.test(out.text));
  assert.equal(out.sources.length, 2);
  assert.equal(media.shapeSnapshot({ output_text: 'short' }).status, 'failed');
  // The endpoint calls the Agent API, not the retired Sonar chat completions.
  process.env.SUPABASE_URL = 'https://sb.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  process.env.PERPLEXITY_API_KEY = 'pplx';
  const urls = [];
  const fetchImpl = async (url, opts = {}) => {
    urls.push(String(url));
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'u1' }) };
    if (String(url).endsWith('/v1/agent')) { assert.equal(JSON.parse(opts.body).preset, 'low'); return { ok: true, status: 200, json: async () => body }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const res = { code: 200, body: null }; res.status = (c) => { res.code = c; return res; }; res.json = (b) => { res.body = b; return res; }; res.end = () => res; res.setHeader = () => res;
  await media.default({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { kind: 'snapshot', brand: 'Quaise' } }, res, { fetchImpl });
  assert.equal(res.code, 200);
  assert.equal(res.body.status, 'completed');
  assert.ok(!urls.some(u => u.includes('chat/completions')));
  delete process.env.PERPLEXITY_API_KEY;
});

test('v4.24.2: connection checks for Perplexity and Grok on the admin page', async () => {
  process.env.SUPABASE_URL = 'https://sb.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  const mk = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; r.end = () => r; r.setHeader = () => r; return r; };
  const auth = { ok: true, json: async () => ({ id: 'u1' }) };

  // Perplexity: a tiny live call to the Agent API, the fast preset.
  process.env.PERPLEXITY_API_KEY = 'pplx';
  let sent = null;
  const pFetch = (status) => async (url, opts = {}) => {
    if (String(url).includes('/auth/v1/user')) return auth;
    if (String(url).endsWith('/v1/agent')) { sent = JSON.parse(opts.body); return { ok: status === 200, status, json: async () => (status === 200 ? { model: 'perplexity/sonar', output_text: 'OK' } : { error: { message: 'gone' } }) }; }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  let res = mk();
  await media.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: pFetch(200) });
  assert.equal(res.body.ok, true);
  assert.deepEqual(sent, media.CHECK_REQUEST);
  assert.equal(sent.preset, 'fast');
  res = mk();
  await media.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: pFetch(402) });
  assert.equal(res.body.ok, false);
  assert.match(res.body.error, /out of credit/);
  delete process.env.PERPLEXITY_API_KEY;

  // Grok: free, the key's record and the account's models.
  process.env.XAI_API_KEY = 'xai';
  const live = [];
  let liveAnswer = () => ({ ok: true, status: 200, json: async () => ({ output_text: JSON.stringify(SOCIAL), usage: { server_side_tool_usage_details: { x_posts_fetched: 3 } } }) });
  const gFetch = (models, key = {}) => async (url, opts = {}) => {
    if (String(url).includes('/auth/v1/user')) return auth;
    if (String(url).endsWith('/v1/api-key')) return { ok: true, status: 200, json: async () => ({ name: 'compass', ...key }) };
    if (String(url).endsWith('/v1/models')) return { ok: true, status: 200, json: async () => ({ data: models.map(id => ({ id })) }) };
    if (String(url) === 'https://api.x.ai/v1/responses') { live.push(JSON.parse(opts.body)); return liveAnswer(JSON.parse(opts.body)); }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  res = mk();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: gFetch(['grok-4.7', 'grok-4.6']) });
  assert.equal(res.body.ok, true);
  assert.equal(res.body.keyName, 'compass');
  assert.equal(live.length, 1, 'one small live X search');
  assert.equal(live[0].max_tool_calls, 1);
  assert.equal(res.body.fallback, false);
  assert.equal(res.body.postsFetched, 3);
  // v4.24.3: a refused request falls back to plainer forms, and the check says so.
  live.length = 0;
  liveAnswer = (b) => (b.text || b.max_tool_calls ? { ok: false, status: 400, json: async () => ({ error: 'Invalid argument: from_date' }) } : { ok: true, status: 200, json: async () => ({ output_text: JSON.stringify(SOCIAL) }) });
  res = mk();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: gFetch(['grok-4.7']) });
  assert.equal(res.body.ok, true);
  assert.equal(res.body.fallback, true);
  assert.equal(res.body.attempt, 'plain X search');
  assert.deepEqual(live.map(b => [!!b.text, !!b.max_tool_calls]), [[true, true], [false, true], [false, false]]);
  assert.deepEqual(live[2].tools, [{ type: 'x_search' }, { type: 'web_search' }]);
  // Refused in every form: the check names xAI's reason.
  liveAnswer = () => ({ ok: false, status: 400, json: async () => ({ error: 'Invalid argument: tools' }) });
  res = mk();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: gFetch(['grok-4.7']) });
  assert.equal(res.body.ok, false);
  assert.match(res.body.error, /a test X search failed\. structured output: Invalid argument: tools \| JSON in the answer: .* \| plain X search: /);
  // Credit problems are not retried.
  live.length = 0;
  liveAnswer = () => ({ ok: false, status: 402, json: async () => ({}) });
  res = mk();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: gFetch(['grok-4.7']) });
  assert.equal(live.length, 1);
  assert.match(res.body.error, /out of credit/);
  liveAnswer = () => ({ ok: true, status: 200, json: async () => ({ output_text: JSON.stringify(SOCIAL) }) });
  res = mk();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: gFetch(['grok-4.6', 'grok-4-1-fast']) });
  assert.equal(res.body.ok, false);
  assert.match(res.body.error, /grok-4\.7 is not one of its models \(it has grok-4\.6, grok-4-1-fast\)\. Set XAI_MODEL/);
  res = mk();
  await api.default({ method: 'GET', headers: { authorization: 'Bearer t' }, query: { check: '1' } }, res, { fetchImpl: gFetch(['grok-4.7'], { api_key_blocked: true }) });
  assert.equal(res.body.ok, false);
  assert.match(res.body.error, /blocked or disabled/);
  delete process.env.XAI_API_KEY;

  assert.ok(app.includes('<SerpApiCheck />\n          <PerplexityCheck />\n          <GrokCheck />'));
  assert.ok(app.includes('data-field={`${src.id}-error`}'), 'a skipped teaser source shows its reason');
  assert.ok(app.includes('url="/api/media-audit?check=1"') && app.includes('url="/api/grok?check=1"'));
});

test('v4.24.4: the prospect never sees an X handle or a link in the pulse', () => {
  const p = g.clientXPulse({ status: 'ok', audit: { ...SOCIAL, scorecard: [], summary: ['@tradeReporter praised the launch https://x.com/b/status/2 widely.'], complaints: ['@angry_user says billing is wrong'] } });
  assert.equal(p.summary[0], 'one account praised the launch widely.');
  assert.equal(p.complaints[0], 'one account says billing is wrong');
});

test('v4.24.7: Grok answers with fences, citation markers or trailing commas are read; an unreadable one is restated once', async () => {
  const json = JSON.stringify(SOCIAL);
  assert.ok(api.readAuditJson('```json\n' + json + '\n```'));
  assert.ok(api.readAuditJson('Here is the audit: ' + json.replace('"summary":', '"summary" [[1]](https://x.com/a/status/1):'.replace(' [[1]](https://x.com/a/status/1)', '')) + ' Hope that helps.'));
  const withMarkers = json.replace('],"scorecard"', '] [[1]](https://x.com/a/status/1),"scorecard"');
  assert.equal(JSON.parse(JSON.stringify(api.readAuditJson(withMarkers))).volume.postsRead, 96);
  assert.ok(api.readAuditJson(json.replace(']}', '],}')) || api.readAuditJson(json.slice(0, -1) + ',}'));
  assert.equal(api.readAuditJson('no json at all'), null);
  assert.equal(api.answerText({ output: [{ type: 'message', content: [{ type: 'text', text: 'abc' }] }] }), 'abc');
  const cut = api.shapeGrokResult({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output_text: '{"summary": ["half' });
  assert.match(cut.error, /cut short \(max_output_tokens\)/);

  process.env.SUPABASE_URL = 'https://sb.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
  process.env.XAI_API_KEY = 'xai';
  const sent = [];
  const fetchImpl = async (url, opts = {}) => {
    if (String(url).includes('/auth/v1/user')) return { ok: true, json: async () => ({ id: 'u1' }) };
    const b = JSON.parse(opts.body);
    sent.push(b);
    if (!b.previous_response_id) return { ok: true, status: 200, json: async () => ({ id: 'resp_1', output_text: 'I found a lot of posts but forgot the JSON.', usage: { server_side_tool_usage_details: { x_posts_fetched: 77 } } }) };
    return { ok: true, status: 200, json: async () => ({ id: 'resp_2', output_text: json }) };
  };
  const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (x) => { r.body = x; return r; }; r.end = () => r; r.setHeader = () => r;
  await api.default({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { kind: 'social', brand: 'Quaise' } }, r, { fetchImpl });
  assert.equal(r.code, 200);
  assert.equal(r.body.restated, true);
  assert.equal(r.body.postsFetched, 77);
  assert.equal(sent[1].previous_response_id, 'resp_1');
  assert.equal(sent[1].tools, undefined, 'no new searches');
  assert.equal(sent[0].max_output_tokens, 12000);
  delete process.env.XAI_API_KEY;
});

test('v4.24.8: a run keeps inside its time budget and the page stops waiting', async () => {
  // No fallback form is tried when too little time is left.
  const sent = [];
  let t = 0;
  const fetchImpl = async (url, opts) => { sent.push(JSON.parse(opts.body)); t += 200000; return { ok: false, status: 400, json: async () => ({ error: 'bad' }) }; };
  const out = await api.callGrok({ kind: 'social', brand: 'Q' }, { key: 'k', model: 'grok-4.7', fetchImpl, deadline: 270000, now: () => t });
  assert.equal(sent.length, 1);
  assert.match(out.tried[1], /not tried, too little time left/);
  // The browser gives up after its own limit.
  const hang = (url, opts) => new Promise((_, reject) => opts.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e); }));
  const res = await g.runGrokAudit({ kind: 'social', brand: 'Q' }, hang, { timeoutMs: 20 });
  assert.match(res.error, /No answer after five minutes/);
  assert.ok(app.includes('Grok is reading X: {Math.floor(ga.elapsed / 60)}'));
});


test('v4.24.9: the social X audit reads the brand\'s own account, and the X channel has no paste box', () => {
  assert.match(g.grokPrompt('social', { brand: 'Q' }, NOW), /The brand's own account: its handle, roughly how many posts a week/);
  assert.ok(g.GROK_SCHEMA.required.includes('ownAccount'));
  const raw = { ...SOCIAL, ownAccount: { handle: '@QuaiseEnergy', postsPerWeek: 3.5, themes: ['drilling milestones', 'hiring'], engagement: 'Ten to forty likes; the drilling video did best.', voice: 'Confident and technical.' } };
  const t = g.grokAuditText(raw, 'social');
  assert.match(t, /THE BRAND'S OWN ACCOUNT\n- Handle: @QuaiseEnergy, about 3.5 posts a week\n- Posts about: drilling milestones; hiring/);
  assert.match(g.grokPromptBlock(raw, 'social'), /The brand's own account @QuaiseEnergy: about 3.5 posts a week, about drilling milestones, hiring\./);
  assert.ok(!g.grokAuditText(SOCIAL, 'social').includes("OWN ACCOUNT"), 'nothing when there is no account');
  assert.ok(app.includes('data-field="x-by-grok"'));
  assert.ok(app.includes("{inputs.xContent && notesField('so-x-notes', 'xContent', 'Earlier notes')}"), 'old notes stay visible');
  assert.ok(!app.includes("{notesField('so-x-notes', 'xContent')}"));
});

test('v4.25.3: the earned check runs as two shorter Grok runs side by side, and keeps what finished', async () => {
  const card = (rows) => rows.map(([d, sc]) => ({ dimension: d, score: sc, justification: `${d} why`, example: '' }));
  const pickup = { ...SOCIAL, summary: ['Pickup finding'], scorecard: card([['Coverage pickup on X', 4], ['Quality of amplifiers', 3]]), pickup: [{ item: 'Drilling to 20 km', url: '', sharedBy: 'staff', note: '' }], limitations: ['a'] };
  const share = { ...SOCIAL, summary: ['Share finding'], scorecard: card([['Share of X conversation', 5]]), shareOfConversation: { brandShare: 22, peers: [{ name: 'Fervo', share: 78 }], note: 'sample' }, limitations: ['b'] };
  const sent = [];
  const fetchImpl = (fail) => async (url, opts) => {
    const b = JSON.parse(opts.body);
    sent.push(b.part);
    if (fail === b.part) return { ok: false, status: 504, headers: { get: () => 'application/json' }, json: async () => ({ error: 'Grok was still searching' }) };
    return { ok: true, status: 200, json: async () => ({ status: 'completed', audit: b.part === 'share' ? share : pickup, postsFetched: b.part === 'share' ? 30 : 50, cost: 0.1 }) };
  };
  const both = await g.runGrokAudit({ kind: 'earned', brand: 'Q' }, fetchImpl(null));
  assert.deepEqual(sent.sort(), ['pickup', 'share'], 'both parts, at once');
  assert.equal(both.status, 'completed');
  assert.deepEqual(both.audit.scorecard.map(r => r.score), [4, 3, 5]);
  assert.equal(both.audit.shareOfConversation.brandShare, 22);
  assert.equal(both.audit.pickup.length, 1);
  assert.equal(both.postsFetched, 80);
  assert.equal(both.partial, false);
  const half = await g.runGrokAudit({ kind: 'earned', brand: 'Q' }, fetchImpl('share'));
  assert.equal(half.status, 'completed', 'the half that finished is kept');
  assert.equal(half.partial, true);
  assert.equal(half.audit.scorecard[2].score, null, 'share not measured');
  assert.ok(half.audit.limitations.some(l => /share of conversation did not finish/.test(l)));
  const none = await g.runGrokAudit({ kind: 'earned', brand: 'Q' }, async () => ({ ok: false, status: 504, headers: { get: () => 'application/json' }, json: async () => ({ error: 'slow' }) }));
  assert.equal(none.status, 'failed');
  assert.equal(api.buildGrokRequest({ kind: 'earned', brand: 'Q', part: 'share' }, { now: NOW }).max_tool_calls, 4);
  assert.equal(api.buildGrokRequest({ kind: 'earned', brand: 'Q', part: 'pickup' }, { now: NOW }).max_tool_calls, 5);
});


test('v4.25.4: an empty draft glued to the real audit is read, and the real audit kept', () => {
  const empty = { summary: [], scorecard: [], volume: { level: 'none', postsRead: 0, note: '' }, sentiment: { positive: 0, neutral: 0, negative: 0, mixed: 0 }, voices: [], praise: [] };
  const glued = JSON.stringify(empty) + JSON.stringify(SOCIAL);
  const read = api.readAuditJson(glued);
  assert.equal(read.volume.postsRead, 96, 'the real audit, not the draft');
  assert.deepEqual(api.jsonObjects('x {"a":"}{"} y {"b":{"c":1}}').length, 2, 'braces inside strings do not split objects');
  const body = { output_text: glued, output: [
    { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(empty) }] },
    { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(SOCIAL) }] },
  ] };
  const r = api.shapeGrokResult(body);
  assert.equal(r.status, 'completed');
  assert.equal(r.audit.volume.postsRead, 96);
  assert.ok(api.richness(SOCIAL) > api.richness(empty));
});
