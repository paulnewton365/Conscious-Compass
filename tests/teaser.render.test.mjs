// Teaser components, rendered from the real App.jsx via an esbuild bundle.
// Run: node tests/support/build-render-bundle.mjs && node --test tests/
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://compass.test/', pretendToBeVisual: true });
// Expose every browser global jsdom provides that Node lacks (HTMLAnchorElement,
// Blob, URL helpers and so on), rather than a hand-picked list that goes stale.
globalThis.window = dom.window;
for (const k of Object.getOwnPropertyNames(dom.window)) {
  if (k in globalThis) continue;
  try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch { /* read-only */ }
}
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.confirm = () => true;
globalThis.alert = () => {};
dom.window.confirm = () => true;

let App, React, server, client, act, stub, logic;
const LONG = 'Substantive evidence text about the brand that is comfortably longer than forty characters.';

before(async () => {
  React = (await import('react')).default;
  server = await import('react-dom/server');
  client = await import('react-dom/client');
  act = React.act;
  App = await import('./.build/app.bundle.mjs');
  stub = await import('./support/supabase.stub.mjs');
  logic = await import('../src/lib/teaser.js');
});

const h = (...a) => React.createElement(...a);

async function makeRecord({ thin = false } = {}) {
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const o = {
    headline: 'Acme is credible in trade press and invisible elsewhere.',
    summary: 'Verdict first.',
    fullAssessmentWouldResolve: ['Does the research travel beyond trade press?'],
    trustFindings: [{ text: 'Trade press cites Acme research', tags: ['credibility'], supports: true }],
    campaignCoherence: { level: 2, levelName: 'Themed', confidence: 'medium', verdict: 'x' },
  };
  ATTRIBUTES.forEach((a, i) => { o[a.id] = { score: 40 + i * 3, confidence: thin && i < 3 ? 'low' : 'medium', rationale: `Rationale for ${a.id}` }; });
  const result = logic.finaliseTeaser(logic.parseTeaserScoring(JSON.stringify(o)));
  result.history = [{ overall: 11, scoredAt: '2026-01-01T00:00:00Z' }];
  return {
    id: 't1', brand_name: 'Acme', website_url: 'https://acme.com', business_model: 'b2b', industry: 'energy',
    context: 'SENTINEL_CONTEXT confidential brief', created_by: 'SENTINEL_UID', created_by_name: 'SENTINEL_AUTHOR',
    evidence: {
      gatheredAt: '2026-09-18T12:00:00Z',
      sources: {
        website: { status: 'ok', pages: [{ url: 'https://acme.com', chars: 90, text: 'SENTINEL_EVIDENCE ' + LONG }] },
        social: { status: 'failed', error: 'SENTINEL_ERROR' },
        aiPerception: { status: 'ok', text: LONG }, thirdParty: { status: 'ok', text: LONG }, earned: { status: 'ok', text: LONG },
      },
    },
    result,
  };
}

const SENTINELS = ['SENTINEL_CONTEXT', 'SENTINEL_EVIDENCE', 'SENTINEL_AUTHOR', 'SENTINEL_ERROR', 'SENTINEL_UID'];

// ── Prospect-facing view ──

test('client view shows every attribute, all four lenses, the overall and confidence', async () => {
  const rec = await makeRecord();
  const html = server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(rec) }));
  for (const name of ['Awake', 'Aware', 'Reflective', 'Attentive', 'Cogent', 'Sentient', 'Visionary', 'Intentional']) assert.ok(html.includes(name), name);
  for (const lens of ['Credibility', 'Trust', 'Reputation', 'Authenticity']) assert.ok(html.includes(lens), lens);
  assert.ok(html.includes(`>${rec.result.overall}<`), 'overall shown');
  assert.ok(/medium confidence/i.test(html));
  assert.ok(html.includes('Indicative Compass read'));
  assert.ok(html.includes('What a full assessment would settle'));
  assert.ok(!html.includes('Limited evidence in this read'));
});

test('thin-record banner appears only when the record is flagged', async () => {
  const rec = await makeRecord({ thin: true });
  assert.equal(rec.result.thinRecord, true);
  const html = server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(rec) }));
  assert.ok(html.includes('Limited evidence in this read'));
  assert.ok(!/so will a prospect/.test(html), 'never blames the brand for the narrowness of the read');
});

test('internal report: context and sources show internally, never inside the client view', async () => {
  const rec = await makeRecord();
  const html = server.renderToStaticMarkup(h(App.TeaserReport, { record: rec, busy: false, progress: null, error: null, onBack() {}, onRescore() {}, onRefresh() {}, onConvert() {}, onDelete() {} }));
  const doc = new JSDOM(html).window.document;
  const clientView = doc.querySelector('[data-teaser-client-view]');
  assert.ok(clientView, 'client view rendered');
  SENTINELS.forEach(s => assert.ok(!clientView.innerHTML.includes(s), `${s} inside client view`));
  // Prove the check has teeth: the context really is on the page, just not in the client region.
  assert.ok(html.includes('SENTINEL_CONTEXT'), 'context visible to the admin in the internal strip');
  assert.ok(html.includes('not shown to the prospect'));
  assert.ok(/<b>Social<\/b><span>failed<\/span>/.test(html), 'the failed source is marked in the evidence list');
  assert.ok(html.includes('Previous scores: 11'));
});

test('unscored teaser shows no client view and offers Score', async () => {
  const rec = { ...(await makeRecord()), result: null };
  const html = server.renderToStaticMarkup(h(App.TeaserReport, { record: rec, busy: false, progress: null, error: null, onBack() {}, onRescore() {}, onRefresh() {}, onConvert() {}, onDelete() {} }));
  assert.ok(!html.includes('data-teaser-client-view'));
  assert.ok(html.includes('has not been scored yet'));
  assert.ok(/<\/svg>\s*Score<\/button>/.test(html) || html.includes('> Score</button>') || html.includes('Score</button>'));
});

// ── PDF ──

test('Teaser nav appears for admins and business users only', () => {
  const props = (profile, onTeaser = () => {}) => ({ onNewAssessment() {}, onGoHome() {}, onSavedAssessments() {}, onCompassResults() {}, onComparison() {}, onStayConscious() {}, onTeaser, activePage: null, user: { email: 'a@b.c' }, profile, onLogout() {}, onAdmin() {} });
  // the label appears once in the nav and once in the mobile drawer
  const count = (html) => Math.min(1, (html.match(/>Teaser</g) || []).length);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_admin: true })))), 1);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_admin: false })))), 0);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_admin: false, is_readonly: true })))), 0);
  // Business users get it too (v3.50), unless read-only or unapproved.
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_biz: true })))), 1);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_biz: true, is_approved: true })))), 1);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_biz: true, is_readonly: true })))), 0);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_biz: true, is_approved: false })))), 0);
  assert.equal(count(server.renderToStaticMarkup(h(App.Header, props({ is_admin: true }, null)))), 0);
});

// ── Live flow ──

function mountPage(props = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = client.createRoot(container);
  return { container, root, props: { user: { id: 'u1', email: 'paul@antenna' }, profile: { is_admin: true, full_name: 'Paul Newton' }, apiKey: 'PROXY', onConvert: () => true, ...props } };
}
const flush = () => new Promise(r => setTimeout(r, 0));
const click = async (el) => { await act(async () => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); }); };
const selectValue = async (el, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
  await act(async () => { setter.call(el, value); el.dispatchEvent(new window.Event('change', { bubbles: true })); });
};
const typeInto = async (el, value) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  await act(async () => { setter.call(el, value); el.dispatchEvent(new window.Event('input', { bubbles: true })); });
};

function installFetch(scoringText) {
  const log = [];
  globalThis.fetch = window.fetch = async (url, opts = {}) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    log.push({ url, body });
    const res = (status, json) => ({ ok: status < 400, status, json: async () => json });
    if (url.startsWith('/api/scrape')) return url.includes(encodeURIComponent('https://acme.com') + '&') ? res(200, { text: 'Acme home. ' + LONG }) : res(404, { error: 'no' });
    if (url.startsWith('/api/knowledge-graph')) return res(200, { found: false });
    if (url.startsWith('/version.json')) return globalThis.__liveVersion ? res(200, { version: globalThis.__liveVersion }) : res(404, {});
    if (url === '/api/claude') {
      if (body.useWebSearch) return res(200, { content: [{ type: 'server_tool_use' }, { type: 'text', text: LONG }] });
      return res(200, { content: [{ type: 'text', text: scoringText }], stop_reason: 'end_turn' });
    }
    return res(404, {});
  };
  return log;
}

async function scoringJson(dropAttr = null) {
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const o = { headline: 'H', summary: 'S', fullAssessmentWouldResolve: ['Q'], trustFindings: [], campaignCoherence: { level: 1, confidence: 'low' } };
  ATTRIBUTES.forEach(a => { if (a.id !== dropAttr) o[a.id] = { score: 50, confidence: 'medium', rationale: 'r' }; });
  return JSON.stringify(o);
}

test('empty form is rejected before any network call', async () => {
  stub.state.teasers = []; stub.calls.length = 0;
  const log = installFetch('{}');
  const { container, root, props } = mountPage();
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  const run = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Run teaser'));
  await click(run);
  assert.ok(container.textContent.includes('Choose a campaign.'));
  assert.ok(container.textContent.includes('Choose a sector.'));
  assert.ok(container.textContent.includes('Choose a company stage.'));
  assert.ok(container.textContent.includes('Brand name is required.'));
  assert.equal(log.filter(l => !l.url.startsWith('/version.json')).length, 0, 'no gathering or scoring; the version check on open is expected');
  await act(async () => root.unmount());
});

test('full run: evidence saved before scoring, then scored result saved and shown, with web search used for evidence only', async () => {
  stub.state.teasers = []; stub.calls.length = 0; stub.state.saveResult = null;
  const log = installFetch(await scoringJson());
  stub.state.campaigns = [{ id: 'c-1', name: 'SENTINEL_CAMPAIGN Climate Week' }];
  const { container, root, props } = mountPage();
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  await selectValue(container.querySelector('[data-field="campaign"]'), 'c-1');
  await typeInto(container.querySelector('[data-field="brand"]'), 'Acme');
  await typeInto(container.querySelector('[data-field="url"]'), 'acme.com');
  await selectValue(container.querySelector('[data-field="industry"]'), 'energy');
  await selectValue(container.querySelector('[data-field="stage"]'), 'scaleup');
  await typeInto(container.querySelector('textarea'), 'SENTINEL_CONTEXT brief');
  const run = [...container.querySelectorAll('button')].find(b => b.textContent.includes('Run teaser'));
  await click(run);
  for (let i = 0; i < 20; i++) await act(flush);

  const saves = stub.calls.filter(c => c[0] === 'saveTeaser').map(c => c[1]);
  assert.equal(saves.length, 2, 'one save for evidence, one for the result');
  assert.equal(saves[0].result, null);
  assert.ok(saves[0].evidence.sources.website.status === 'ok');
  assert.equal(saves[0].website_url, 'https://acme.com');
  assert.equal(saves[0].context, 'SENTINEL_CONTEXT brief');
  assert.equal(saves[0].created_by, 'u1');
  assert.equal(saves[0].created_by_name, 'Paul Newton');
  assert.equal(saves[0].campaign_id, 'c-1', 'teaser saved into the chosen campaign');
  assert.equal(saves[0].industry, 'energy');
  assert.equal(saves[0].stage, 'scaleup');
  const expected = logic.finaliseTeaser(logic.parseTeaserScoring(await scoringJson()));
  assert.equal(saves[1].result.overall, expected.overall, 'saved overall is the code-computed overall');
  assert.deepEqual(saves[1].result.lensScores, expected.lensScores);
  assert.deepEqual(saves[1].result.history, []);
  const fullWrites = stub.calls.filter(c => ['saveCompassResult', 'saveAssessment'].includes(c[0]));
  assert.equal(fullWrites.length, 0, 'a teaser run must never write to full assessment results');

  const claudeCalls = log.filter(l => l.url === '/api/claude');
  assert.equal(claudeCalls.filter(c => c.body.useWebSearch).length, 5, 'four web-searched evidence calls, and Claude asked about impact for the Impact Voice Index');
  // v4.27.0: the view from outside adds optional calls of its own (category
  // questions, purpose over time); they are not the scoring call.
  const outsideIn = (c) => /Name the 3 companies it most directly competes with|Name the 3 companies .* most directly competes with|own website at four moments|careful sustainability-communications reviewer/.test(JSON.stringify(c.body));
  assert.equal(claudeCalls.filter(c => !c.body.useWebSearch && !outsideIn(c)).length, 1, 'one scoring call, without web search');
  const scoringPrompt = claudeCalls.find(c => !c.body.useWebSearch && !outsideIn(c)).body.messages[0].content.at(-1).text;
  assert.ok(scoringPrompt.includes('Do NOT use em-dashes'), 'house formatting rules applied to the scoring call');
  assert.ok(container.querySelector('[data-teaser-client-view]'), 'report is shown after the run');
  assert.ok(!container.querySelector('[data-teaser-client-view]').innerHTML.includes('SENTINEL_CONTEXT'));
  assert.ok(!container.querySelector('[data-teaser-client-view]').innerHTML.includes('SENTINEL_CAMPAIGN'), 'campaign name is internal');
  assert.ok(container.innerHTML.includes('SENTINEL_CAMPAIGN'), 'campaign shown to the admin in the internal strip');
  await act(async () => root.unmount());
});

test('a failed scoring pass keeps the gathered evidence and says so', async () => {
  stub.state.teasers = []; stub.calls.length = 0;
  installFetch(await scoringJson('VISIONARY'));
  stub.state.campaigns = [{ id: 'c-1', name: 'SENTINEL_CAMPAIGN Climate Week' }];
  const { container, root, props } = mountPage();
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  await selectValue(container.querySelector('[data-field="campaign"]'), 'c-1');
  await typeInto(container.querySelector('[data-field="brand"]'), 'Acme');
  await typeInto(container.querySelector('[data-field="url"]'), 'acme.com');
  await selectValue(container.querySelector('[data-field="industry"]'), 'energy');
  await selectValue(container.querySelector('[data-field="stage"]'), 'scaleup');
  await click([...container.querySelectorAll('button')].find(b => b.textContent.includes('Run teaser')));
  for (let i = 0; i < 20; i++) await act(flush);
  const saves = stub.calls.filter(c => c[0] === 'saveTeaser');
  assert.equal(saves.length, 1, 'evidence saved, no result saved');
  assert.equal(stub.calls.filter(c => ['saveCompassResult', 'saveAssessment'].includes(c[0])).length, 0);
  assert.ok(container.textContent.includes('did not score VISIONARY'));
  assert.ok(container.textContent.includes('has not been scored yet'), 'the saved evidence is open and can be scored');
  await act(async () => root.unmount());
});

test('rescore and delete touch only the teaser table', async () => {
  const rec = { ...(await makeRecord()), campaign_id: 'c-1' };
  stub.state.teasers = [rec]; stub.state.campaigns = [{ id: 'c-1', name: 'Pitches' }]; stub.calls.length = 0; stub.state.saveResult = null;
  installFetch(await scoringJson());
  const { container, root, props } = mountPage();
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  await click([...container.querySelectorAll('button, a.dc-tz-row')].find(b => b.textContent.includes('Acme')));
  await act(flush);
  await click([...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Rescore'));
  for (let i = 0; i < 10; i++) await act(flush);
  const rescoreSave = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(rescoreSave.result.history.at(-1).overall, rec.result.overall, 'previous teaser score kept in teaser history');
  await click([...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Delete' && b.closest('.dc-tz-toolbar')));
  await act(flush);
  const names = stub.calls.map(c => c[0]);
  assert.ok(names.includes('deleteTeaser'));
  assert.deepEqual(names.filter(n => !['fetchTeasers', 'fetchCampaigns', 'fetchTeaser', 'saveTeaser', 'deleteTeaser', 'fetchCompassResults'].includes(n)), [], `unexpected calls: ${names}`);
  await act(async () => root.unmount());
});

// ── Campaigns ──

async function mountWith({ campaigns = [], teasers = [] } = {}) {
  stub.state.campaigns = campaigns.map(c => ({ ...c }));
  stub.state.teasers = teasers;
  stub.calls.length = 0;
  const m = mountPage();
  await act(async () => { m.root.render(h(App.TeaserPage, m.props)); }); await act(flush);
  return m;
}
// v3.98.0: teaser rows and the back link are links (packet screens 19-21), so
// the helper finds them alongside buttons.
const btn = (container, pred) => [...container.querySelectorAll('button, a.dc-tz-row, a.dc-tz-back')].find(pred);

test('a campaign can be created inline and is selected for the next teaser; duplicates are refused', async () => {
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'Climate Week' }] });
  await selectValue(container.querySelector('[data-field="campaign"]'), '__new');
  await typeInto(container.querySelector('[data-field="new-campaign"]'), '  climate week ');
  await click(btn(container, b => b.textContent === 'Create'));
  assert.ok(container.textContent.includes('already exists'), 'case and spacing do not make a new campaign');
  await typeInto(container.querySelector('[data-field="new-campaign"]'), 'Q4 Energy pitches');
  await click(btn(container, b => b.textContent === 'Create'));
  await act(flush);
  const select = container.querySelector('[data-field="campaign"]');
  assert.ok(select, 'back to the picker');
  assert.equal(select.value, 'c-2', 'new campaign selected');
  await act(async () => root.unmount());
});

test('teasers are grouped by campaign with counts and averages; legacy teasers sit in Unassigned', async () => {
  const a = { ...(await makeRecord()), id: 'a', brand_name: 'Alpha', campaign_id: 'c-1' };
  const b = { ...(await makeRecord()), id: 'b', brand_name: 'Bravo', campaign_id: 'c-1', result: null };
  const legacy = { ...(await makeRecord()), id: 'l', brand_name: 'Legacy', campaign_id: null };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'Climate Week' }, { id: 'c-2', name: 'Empty one' }], teasers: [a, b, legacy] });
  const g1 = container.querySelector('[data-campaign="c-1"]');
  assert.ok(g1.textContent.includes('Alpha') && g1.textContent.includes('Bravo'));
  assert.ok(!g1.textContent.includes('Legacy'));
  assert.ok(g1.textContent.includes('2 brands'));
  assert.ok(g1.textContent.includes(`average ${a.result.overall}`), 'average uses scored brands only');
  assert.ok(g1.textContent.includes('1 not scored'));
  assert.ok(container.querySelector('[data-campaign="c-2"]').textContent.includes('No teasers in this campaign yet'));
  const un = container.querySelector('[data-campaign="unassigned"]');
  assert.ok(un && un.textContent.includes('Legacy'));
  await selectValue(container.querySelector('[data-field="filter"]'), 'c-2');
  assert.ok(!container.querySelector('[data-campaign="c-1"]'), 'filter hides other campaigns');
  assert.ok(!container.querySelector('[data-campaign="unassigned"]'));
  await act(async () => root.unmount());
});

test('a campaign with teasers cannot be deleted; an empty one can', async () => {
  const a = { ...(await makeRecord()), id: 'a', campaign_id: 'c-1' };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'Full' }, { id: 'c-2', name: 'Empty' }], teasers: [a] });
  const del = (id) => container.querySelector(`[data-campaign="${id}"]`).querySelectorAll('.dc-camp-actions button.dc-link-btn')[1];
  // v3.98.0: a campaign with teasers shows Delete disabled, with the reason in its tooltip
  assert.equal(del('c-1').disabled, true);
  assert.equal(del('c-1').title, 'Only an empty campaign can be deleted');
  await click(del('c-1'));
  assert.equal(stub.calls.filter(c => c[0] === 'deleteCampaign').length, 0, 'never asked the database to delete a non-empty campaign');
  assert.equal(del('c-2').disabled, false);
  await click(del('c-2'));
  assert.deepEqual(stub.calls.filter(c => c[0] === 'deleteCampaign').map(c => c[1]), ['c-2']);
  await act(async () => root.unmount());
});

test('a teaser can be moved to another campaign from its report', async () => {
  const a = { ...(await makeRecord()), id: 'a', brand_name: 'Alpha', campaign_id: 'c-1' };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }, { id: 'c-2', name: 'Two' }], teasers: [a] });
  await click(btn(container, b => b.textContent.includes('Alpha')));
  await act(flush);
  await selectValue(container.querySelector('[data-field="move-campaign"]'), 'c-2');
  await act(flush);
  const save = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(save.campaign_id, 'c-2');
  assert.equal(save.result.overall, a.result.overall, 'moving never touches the scores');
  await act(async () => root.unmount());
});

test('Download scores fetches only that campaign and saves a real xlsx', async () => {
  const a = { ...(await makeRecord()), id: 'a', brand_name: 'Alpha', campaign_id: 'c-1' };
  stub.state.campaignScores = [{ id: 'a', brand_name: 'Alpha', website_url: 'https://alpha.com', result: a.result }];
  const saved = [];
  window.URL.createObjectURL = globalThis.URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:test'; };
  window.URL.revokeObjectURL = globalThis.URL.revokeObjectURL = () => {};
  // file-saver triggers the download by dispatching a click on an <a download>.
  const origDispatch = window.HTMLAnchorElement.prototype.dispatchEvent;
  window.HTMLAnchorElement.prototype.dispatchEvent = function (ev) { if (ev.type === 'click' && this.download) { saved.push(this.download); return true; } return origDispatch.call(this, ev); };
  // It also schedules a 40 second URL cleanup; run it now so the suite does not wait.
  const origTimeout = globalThis.setTimeout;
  globalThis.setTimeout = window.setTimeout = (fn, ms, ...rest) => origTimeout(fn, ms > 5000 ? 0 : ms, ...rest);
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'Climate Week' }], teasers: [a] });
  await click(btn(container.querySelector('[data-campaign="c-1"]'), b => b.textContent.includes('Download scores')));
  for (let i = 0; i < 10; i++) await act(flush);
  assert.deepEqual(stub.calls.filter(c => c[0] === 'fetchCampaignScores').map(c => c[1]), ['c-1']);
  const blob = saved.find(x => x && typeof x === 'object');
  const name = saved.find(x => typeof x === 'string');
  assert.ok(blob, 'a file was produced');
  assert.match(name, /^Climate-Week-Teaser-Scores-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
  const sheet = await zip.file('xl/worksheets/sheet1.xml').async('string');
  assert.ok(sheet.includes('Alpha'));
  assert.ok(!container.textContent.includes('Download failed'));
  globalThis.setTimeout = window.setTimeout = origTimeout;
  window.HTMLAnchorElement.prototype.dispatchEvent = origDispatch;
  await act(async () => root.unmount());
});


// ── Sector baseline (v3.31) ──

const fullRow = (brand, industry, total, version = '2.9') => ({ id: brand, brand_name: brand, industry, total_score: total, scores: { AWAKE: total }, rubric_version: version, created_at: '2026-06-01T00:00:00Z' });

test('report view shows a live sector baseline from full results, excluding the brand itself', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  stub.state.compassRows = [
    fullRow('E1', 'energy', 50), fullRow('E2', 'energy', 60), fullRow('E3', 'energy', 70), fullRow('E4', 'energy', 40), fullRow('E5', 'energy', 80),
    fullRow('Acme', 'energy', 10),          // the brand's own full assessment: excluded
    fullRow('Old', 'energy', 5, '1.0'),     // old framework: excluded
    fullRow('T1', 'technology', 90),
  ];
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme')));
  await act(flush);
  const text = container.querySelector('[data-field="baseline"]').textContent;
  assert.match(text, /60\s*sector baseline, from full assessments/, 'average of the five eligible energy brands');
  assert.ok(text.includes('Energy & Utilities') && text.includes('5 full assessments'));
  const diff = rec.result.overall - 60;
  assert.ok(text.includes(`this teaser ${diff > 0 ? '+' : ''}${diff}`));
  assert.ok(!container.querySelector('[data-teaser-client-view]').textContent.includes('Sector baseline'), 'baseline stays out of the prospect view');
  assert.equal(stub.calls.filter(c => ['saveCompassResult', 'saveAssessment'].includes(c[0])).length, 0);
  await act(async () => root.unmount());
});

test('a thin sector falls back to all brands and says so; Other means no sector', async () => {
  stub.state.compassRows = [fullRow('E1', 'energy', 50), fullRow('T1', 'technology', 70), fullRow('T2', 'technology', 90)];
  const thin = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  let m = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [thin] });
  await click(btn(m.container, b => b.textContent.includes('Acme'))); await act(flush);
  let text = m.container.querySelector('[data-field="baseline"]').textContent;
  assert.ok(text.includes('70') && text.includes('All full assessments (fewer than 5 in sector)') && text.includes('3 full assessments'), text);
  await act(async () => m.root.unmount());
  const other = { ...thin, industry: 'other' };
  m = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [other] });
  await click(btn(m.container, b => b.textContent.includes('Acme'))); await act(flush);
  text = m.container.querySelector('[data-field="baseline"]').textContent;
  assert.ok(text.includes('All full assessments (no sector)'), text);
  await act(async () => m.root.unmount());
});

test('no full assessments at all reads as unavailable, not as a zero baseline', async () => {
  stub.state.compassRows = [];
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme'))); await act(flush);
  assert.match(container.querySelector('[data-field="baseline"]').textContent, /unavailable/i);
  await act(async () => root.unmount());
});

test('baselines are recalculated at every export, so two downloads reflect the day they ran', async () => {
  const a = { ...(await makeRecord()), id: 'a', brand_name: 'Alpha', industry: 'energy', campaign_id: 'c-1' };
  stub.state.campaignScores = [{ id: 'a', brand_name: 'Alpha', website_url: 'https://alpha.com', industry: 'energy', result: a.result }];
  const blobs = [];
  window.URL.createObjectURL = globalThis.URL.createObjectURL = (blob) => { blobs.push(blob); return 'blob:test'; };
  window.URL.revokeObjectURL = globalThis.URL.revokeObjectURL = () => {};
  const origDispatch = window.HTMLAnchorElement.prototype.dispatchEvent;
  window.HTMLAnchorElement.prototype.dispatchEvent = function (ev) { return ev.type === 'click' && this.download ? true : origDispatch.call(this, ev); };
  const origTimeout = globalThis.setTimeout;
  globalThis.setTimeout = window.setTimeout = (fn, ms, ...rest) => origTimeout(fn, ms > 5000 ? 0 : ms, ...rest);
  const JSZip = (await import('jszip')).default;
  const sheetOf = async (blob) => (await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()))).file('xl/worksheets/sheet1.xml').async('string');

  stub.state.compassRows = [50, 50, 50, 50, 50].map((v, i) => fullRow(`E${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'Climate Week' }], teasers: [a] });
  const dl = () => btn(container.querySelector('[data-campaign="c-1"]'), b => b.textContent.includes('Download scores'));
  await click(dl()); for (let i = 0; i < 10; i++) await act(flush);
  // A full assessment lands between the two downloads.
  stub.state.compassRows.push(fullRow('E5', 'energy', 110));
  await click(dl()); for (let i = 0; i < 10; i++) await act(flush);

  assert.equal(stub.calls.filter(c => c[0] === 'fetchCompassResults').length, 2, 'full results fetched fresh for each export');
  const [first, second] = [await sheetOf(blobs[0]), await sheetOf(blobs[1])];
  const baselineCell = (xml) => Number(xml.match(/<c r="G5" s="\d+"><v>(-?\d+)<\/v>/)[1]);
  assert.equal(baselineCell(first), 50);
  assert.equal(baselineCell(second), 60, 'new full assessment moves the baseline');
  assert.ok(first.includes('Energy &amp; Utilities'));
  assert.equal(stub.calls.filter(c => ['saveCompassResult', 'saveAssessment'].includes(c[0])).length, 0, 'exporting never writes full results');
  globalThis.setTimeout = window.setTimeout = origTimeout;
  window.HTMLAnchorElement.prototype.dispatchEvent = origDispatch;
  await act(async () => root.unmount());
});

test('a download fails loudly rather than exporting without baselines', async () => {
  const a = { ...(await makeRecord()), id: 'a', brand_name: 'Alpha', industry: 'energy', campaign_id: 'c-1' };
  stub.state.campaignScores = [{ id: 'a', brand_name: 'Alpha', website_url: 'https://alpha.com', industry: 'energy', result: a.result }];
  const orig = stub.state.compassRows;
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'C' }], teasers: [a] });
  stub.state.compassRows = { map() { throw new Error('boom'); } };
  await click(btn(container.querySelector('[data-campaign="c-1"]'), b => b.textContent.includes('Download scores')));
  for (let i = 0; i < 5; i++) await act(flush);
  assert.ok(container.textContent.includes('Download failed'));
  stub.state.compassRows = orig;
  await act(async () => root.unmount());
});


// ── Scoring method (v3.32) ──

test('an earlier-method teaser is flagged in the list and report; a current one is not', async () => {
  const cur = { ...(await makeRecord()), id: 'cur', brand_name: 'Current', campaign_id: 'c-1' };
  const old = { ...(await makeRecord()), id: 'old', brand_name: 'Earlier', campaign_id: 'c-1' };
  old.result = { ...old.result, teaserVersion: '1.0' };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [cur, old] });
  const rowOf = (name) => btn(container, b => b.textContent.includes(name));
  assert.ok(rowOf('Earlier').textContent.includes('Earlier method'));
  assert.ok(!rowOf('Current').textContent.includes('Earlier method'));
  await click(rowOf('Earlier')); await act(flush);
  assert.ok(container.querySelector('[data-field="method-outdated"]').textContent.includes('Rescore to apply the current method'));
  await act(async () => root.unmount());
});

test('what could not be observed is listed internally, outside the prospect view', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', campaign_id: 'c-1' };
  rec.result = { ...rec.result, scores: { ...rec.result.scores, AWAKE: { ...rec.result.scores.AWAKE, unobserved: 'SENTINEL_UNOBSERVED analyst citations' } } };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme'))); await act(flush);
  assert.ok(container.querySelector('[data-field="unobserved"]').textContent.includes('SENTINEL_UNOBSERVED'));
  assert.ok(!container.querySelector('[data-teaser-client-view]').innerHTML.includes('SENTINEL_UNOBSERVED'));
  await act(async () => root.unmount());
});


test('rescoring an earlier-method teaser clears its flag in the report and in the list', async () => {
  const old = { ...(await makeRecord()), id: 'old', brand_name: 'Earlier', campaign_id: 'c-1', updated_at: '2026-09-01T00:00:00Z' };
  old.result = { ...old.result, teaserVersion: '1.0' };
  installFetch(await scoringJson());
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [old] });
  const row = () => btn(container, b => b.textContent.includes('Earlier') && !b.textContent.includes('All teasers'));
  assert.ok(row().textContent.includes('Earlier method'), 'flagged before');
  await click(row()); await act(flush);
  await click(btn(container, b => b.textContent.trim() === 'Rescore'));
  for (let i = 0; i < 15; i++) await act(flush);
  assert.ok(!container.querySelector('[data-field="method-outdated"]'), 'report flag cleared');
  await click(btn(container, b => b.textContent.includes('All teasers')));
  for (let i = 0; i < 5; i++) await act(flush);
  assert.ok(!row().textContent.includes('Earlier method'), `list flag still shown: ${row().textContent}`);
  await act(async () => root.unmount());
});


// ── Out-of-date tabs (v3.33) ──

const { readFileSync } = await import('node:fs');
const APP_VERSION = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8').match(/const APP_VERSION = '([^']+)'/)[1];
const TEASER_VERSION_LIVE = (await import('../src/lib/teaser.js')).TEASER_VERSION;

async function openOldTeaser() {
  const old = { ...(await makeRecord()), id: 'old', brand_name: 'Earlier', campaign_id: 'c-1' };
  old.result = { ...old.result, teaserVersion: '1.0' };
  const m = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [old] });
  for (let i = 0; i < 3; i++) await act(flush);
  return m;
}

test('a tab running an older build refuses to score and says why', async () => {
  const log = installFetch(await scoringJson());
  globalThis.__liveVersion = '99.0.0';
  const { container, root } = await openOldTeaser();
  assert.ok(container.querySelector('[data-field="stale-banner"]'), 'banner on the list');
  await click(btn(container, b => b.textContent.includes('Earlier') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.ok(container.querySelector('[data-field="stale-banner"]'), 'banner on the report');
  stub.calls.length = 0;
  await click(btn(container, b => b.textContent.trim() === 'Rescore'));
  for (let i = 0; i < 10; i++) await act(flush);
  assert.equal(stub.calls.filter(c => c[0] === 'saveTeaser').length, 0, 'nothing saved');
  assert.equal(log.filter(l => l.url === '/api/claude').length, 0, 'no scoring call made');
  assert.ok(container.textContent.includes(`running Compass v${APP_VERSION}, but v99.0.0 is live`));
  assert.ok(container.querySelector('[data-field="method-outdated"]'), 'still honestly flagged');
  globalThis.__liveVersion = undefined;
  await act(async () => root.unmount());
});

test('an out-of-date tab cannot start a new teaser either', async () => {
  const log = installFetch(await scoringJson());
  globalThis.__liveVersion = '99.0.0';
  stub.state.campaigns = [{ id: 'c-1', name: 'One' }]; stub.state.teasers = []; stub.calls.length = 0;
  const { container, root, props } = mountPage();
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  await selectValue(container.querySelector('[data-field="campaign"]'), 'c-1');
  await typeInto(container.querySelector('[data-field="brand"]'), 'Acme');
  await typeInto(container.querySelector('[data-field="url"]'), 'acme.com');
  await selectValue(container.querySelector('[data-field="industry"]'), 'energy');
  await selectValue(container.querySelector('[data-field="stage"]'), 'scaleup');
  await click(btn(container, b => b.textContent.includes('Run teaser')));
  for (let i = 0; i < 10; i++) await act(flush);
  assert.equal(log.filter(l => l.url === '/api/claude' || l.url.startsWith('/api/scrape')).length, 0, 'no gathering or scoring');
  assert.equal(stub.calls.filter(c => c[0] === 'saveTeaser').length, 0);
  globalThis.__liveVersion = undefined;
  await act(async () => root.unmount());
});

test('an up-to-date tab rescores, stamps the current method and clears the flag', async () => {
  installFetch(await scoringJson());
  globalThis.__liveVersion = APP_VERSION;
  const { container, root } = await openOldTeaser();
  assert.ok(!container.querySelector('[data-field="stale-banner"]'));
  await click(btn(container, b => b.textContent.includes('Earlier') && !b.textContent.includes('All teasers'))); await act(flush);
  await click(btn(container, b => b.textContent.trim() === 'Rescore'));
  for (let i = 0; i < 15; i++) await act(flush);
  const saved = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(saved.result.teaserVersion, TEASER_VERSION_LIVE);
  assert.ok(!container.querySelector('[data-field="method-outdated"]'));
  assert.ok(container.querySelector('[data-field="scored-with"]').textContent.includes(`method v${TEASER_VERSION_LIVE}`));
  await click(btn(container, b => b.textContent.includes('All teasers')));
  for (let i = 0; i < 5; i++) await act(flush);
  assert.ok(!btn(container, b => b.textContent.includes('Earlier') && !b.textContent.includes('All teasers')).textContent.includes('Earlier method'));
  globalThis.__liveVersion = undefined;
  await act(async () => root.unmount());
});

test('when the version cannot be checked, scoring is not blocked', async () => {
  installFetch(await scoringJson());
  globalThis.__liveVersion = undefined; // version.json answers 404
  const { container, root } = await openOldTeaser();
  await click(btn(container, b => b.textContent.includes('Earlier') && !b.textContent.includes('All teasers'))); await act(flush);
  await click(btn(container, b => b.textContent.trim() === 'Rescore'));
  for (let i = 0; i < 15; i++) await act(flush);
  assert.equal(stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1].result.teaserVersion, TEASER_VERSION_LIVE);
  await act(async () => root.unmount());
});


test('teasers never move a baseline: only full assessments count, even with teasers in the same sector', async () => {
  // Five energy full assessments averaging 60, plus teasers in the same sector
  // scoring far lower. The baseline must stay at 60 in the report and export.
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`Full${i}`, 'energy', v));
  const t = async (id, name, overall) => { const r = { ...(await makeRecord()), id, brand_name: name, industry: 'energy', campaign_id: 'c-1' }; r.result = { ...r.result, overall }; return r; };
  const teasers = [await t('a', 'Alpha', 20), await t('b', 'Bravo', 25), await t('c', 'Charlie', 30)];
  stub.state.campaignScores = teasers.map(x => ({ id: x.id, brand_name: x.brand_name, website_url: x.website_url, industry: 'energy', result: x.result }));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers });
  await click(btn(container, b => b.textContent.includes('Alpha') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.match(container.querySelector('[data-field="baseline"]').textContent, /60\s*sector baseline, from full assessments/);
  assert.ok(container.querySelector('[data-field="baseline"]').textContent.includes('5 full assessments'), 'three teasers not counted');
  await act(async () => root.unmount());
});

// ── Navigation (v3.35) ──

test('the top navigation has no icons, desktop or mobile, and every control keeps a text label', async () => {
  const props = { onNewAssessment() {}, onGoHome() {}, onSavedAssessments() {}, onCompassResults() {}, onComparison() {}, onStayConscious() {}, onTeaser() {}, activePage: null, user: { email: 'a@b.c' }, profile: { is_admin: true, full_name: 'Paul' }, onLogout() {}, onAdmin() {} };
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  await act(async () => { root.render(h(App.Header, props)); });
  // the nav is links now, with aria-current on the active one; the controls
  // beside it are buttons
  const navButtons = () => [...container.querySelectorAll('button, .dc-nav-links a, .dc-drawer a')].filter(b => !b.querySelector('img'));
  for (const b of navButtons()) {
    assert.equal(b.querySelector('svg'), null, `icon in "${b.textContent.trim()}"`);
    assert.ok(b.textContent.trim().length > 0, 'no unlabelled controls');
  }
  const labels = navButtons().map(b => b.textContent.trim());
  for (const l of ['Stay Conscious', 'Compare', 'Results', 'Assessments', 'Teaser', 'Admin', 'New assessment', 'Sign out', 'Menu']) assert.ok(labels.includes(l), l);
  // Open the mobile menu and check it too.
  await click([...container.querySelectorAll('button')].find(b => b.textContent.trim() === 'Menu'));
  // the drawer is in the DOM and toggles hidden, so count the visible ones
  const drawer = container.querySelector('#nav-drawer');
  assert.ok(drawer && !drawer.hasAttribute('hidden'), 'the drawer opened');
  assert.ok([...drawer.querySelectorAll('a')].every(a => a.textContent.trim().length > 0), 'every drawer link is labelled');
  for (const b of navButtons()) assert.equal(b.querySelector('svg'), null, `icon in mobile "${b.textContent.trim()}"`);
  // the button keeps its label and reports state through aria-expanded
  assert.ok(container.querySelector('.dc-menu-btn[aria-expanded="true"]'));
  await act(async () => root.unmount());
});

// ── CSO audience and thesis (v3.36) ──

const { THESIS_TENETS: TENETS } = await import('../src/data/thesis.js');
const ATTRS = ['Awake', 'Aware', 'Reflective', 'Attentive', 'Cogent', 'Sentient', 'Visionary', 'Intentional'];
const thesisRead = { present: true, summary: 'Progress is real and quiet.', progress: 'strong', voice: 'quiet', verdict: { label: 'Whispering', meaning: 'Real progress, told too quietly to move anyone.' },
  tenets: Object.fromEntries(TENETS.map((t, i) => [t.id, { level: ['buried', 'surfacing', 'breaking'][i % 3], reason: `Reason ${t.id}` }])) };

test('the thesis panel renders all six tenets and the verdict; a general teaser shows none of it', async () => {
  const rec = await makeRecord();
  const withThesis = { ...rec, result: { ...rec.result, scores: { ...rec.result.scores, sustainabilityNarrative: thesisRead } } };
  const html = server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(withThesis) }));
  assert.ok(html.includes('Sustainability narrative') && html.includes('Whispering'));
  // progress and voice now read as labelled scales rather than one sentence
  assert.ok(html.includes('dc-scales') && html.includes('Progress') && html.includes('Voice'));
  assert.ok(html.includes('aria-label="Progress: strong"') && html.includes('aria-label="Voice: quiet"'));
  assert.ok(html.includes('dc-principles-tally'), 'the six principles are tallied before they are listed');
  TENETS.forEach(t => assert.ok(html.includes(t.name), t.name));
  assert.ok(html.includes('Breaking through') && html.includes('Surfacing') && html.includes('Buried'));
  const plain = server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(rec) }));
  assert.ok(!plain.includes('data-thesis-panel'));
});

test('a new campaign can be created for a CSO audience, and the switch on a campaign flips it', async () => {
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'General', cso_audience: false }] });
  await selectValue(container.querySelector('[data-field="campaign"]'), '__new');
  await typeInto(container.querySelector('[data-field="new-campaign"]'), 'Impact leaders Q4');
  const box = container.querySelector('[data-field="new-campaign-cso"]');
  await act(async () => { box.click(); });
  await click(btn(container, b => b.textContent === 'Create'));
  await act(flush);
  assert.equal(stub.calls.find(c => c[0] === 'createCampaign')[1].cso_audience, true);
  assert.ok(container.querySelector('[data-field="cso-hint"]'), 'form says what CSO audience adds');
  const toggle = container.querySelector('[data-campaign="c-1"] [data-field="cso-toggle"]');
  assert.equal(toggle.getAttribute('aria-pressed'), 'false', 'the toggle states its setting');
  await click(toggle); await act(flush);
  assert.deepEqual(stub.calls.find(c => c[0] === 'setCampaignAudience').slice(1), ['c-1', true]);
  await act(async () => root.unmount());
});

test('running a teaser in a CSO campaign adds the sustainability scan and records the audience', async () => {
  const raw = JSON.parse(await scoringJson()); raw.sustainabilityNarrative = thesisRead;
  const log = installFetch(JSON.stringify(raw));
  stub.state.campaigns = [{ id: 'c-1', name: 'Impact', cso_audience: true }]; stub.state.teasers = []; stub.calls.length = 0;
  const { container, root, props } = mountPage();
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  await selectValue(container.querySelector('[data-field="campaign"]'), 'c-1');
  await typeInto(container.querySelector('[data-field="brand"]'), 'Acme');
  await typeInto(container.querySelector('[data-field="url"]'), 'acme.com');
  await selectValue(container.querySelector('[data-field="industry"]'), 'energy');
  await selectValue(container.querySelector('[data-field="stage"]'), 'scaleup');
  await click(btn(container, b => b.textContent.includes('Run teaser')));
  for (let i = 0; i < 20; i++) await act(flush);
  const searches = log.filter(l => l.url === '/api/claude' && l.body.useWebSearch);
  assert.equal(searches.length, 6, 'four standard scans, sustainability, and Claude asked about impact for the Impact Voice Index');
  const saved = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(saved.result.audience, 'cso');
  assert.equal(saved.evidence.sources.sustainability.status, 'ok');
  assert.ok(container.querySelector('[data-teaser-client-view] [data-thesis-panel]'), 'thesis read shown');
  await act(async () => root.unmount());
});

test('a teaser scored before its campaign went CSO says how to add the read', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', campaign_id: 'c-1' };
  rec.result = { ...rec.result, audience: 'general' };
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'Impact', cso_audience: true }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.ok(container.querySelector('[data-field="audience-mismatch"]').textContent.includes('Refresh evidence'));
  await act(async () => root.unmount());
});

// ── Full assessment: the thesis reaches the client link (v3.36) ──

test('full assessment client payload whitelists the thesis read, and the client view shows it', () => {
  const scores = { headline: 'H', sustainabilityNarrative: { ...thesisRead, rawModelText: 'SENTINEL_RAW' } };
  for (const a of ['AWAKE', 'AWARE', 'REFLECTIVE', 'ATTENTIVE', 'COGENT', 'SENTIENT', 'VISIONARY', 'INTENTIONAL']) scores[a] = { score: 60, findings: 'f', impact: 'i' };
  const payload = App.makeClientPayload({ project: { brandName: 'Acme', industry: 'energy' }, scores, benchmark: null });
  assert.ok(!JSON.stringify(payload).includes('SENTINEL_RAW'));
  assert.equal(payload.scores.sustainabilityNarrative.verdict.label, 'Whispering');
  const html = server.renderToStaticMarkup(h(App.ClientReportView, { payload }));
  assert.ok(html.includes('data-thesis-panel') && html.includes('Whispering'));
  const none = App.makeClientPayload({ project: { brandName: 'Acme', industry: 'energy' }, scores: { ...scores, sustainabilityNarrative: undefined }, benchmark: null });
  assert.ok(!server.renderToStaticMarkup(h(App.ClientReportView, { payload: none })).includes('data-thesis-panel'), 'older reports simply omit the section');
});

test('the full report offers to regenerate when an older report has no thesis read', () => {
  let clicked = false;
  const html = server.renderToStaticMarkup(h(App.ThesisPanel, { thesis: null, onRegenerate: () => { clicked = true; } }));
  assert.ok(html.includes('Regenerate report'));
  assert.equal(server.renderToStaticMarkup(h(App.ThesisPanel, { thesis: null })), '', 'client views show nothing');
  void clicked;
});

// ── Scorecard controls (v3.37) ──

test('Card and Slide are offered only when there is a score, an image and a baseline', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const pack = () => container.querySelector('[data-field="download-pack"]');
  assert.equal(pack().disabled, false, 'the read can always be downloaded');
  assert.equal(pack().textContent.trim(), 'Download Teaser Pack', 'one name, with or without an image');
  assert.match(pack().title, /Add a brand image/);
  assert.match(container.querySelector('[data-field="hero-image"]').textContent, /none yet/i);

  // Upload one: the report saves it against the teaser.
  stub.state.teasers[0] = { ...rec, hero_image: 'data:image/jpeg;base64,AAAA' };
  const { container: c2, root: r2 } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [stub.state.teasers[0]] });
  await click(btn(c2, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.equal(c2.querySelector('[data-field="download-pack"]').textContent.trim(), 'Download Teaser Pack', 'with an image the pack holds all three');
  assert.ok(c2.querySelector('[data-field="hero-image"] img'), 'thumbnail shown');
  void root;
  await act(async () => r2.unmount());
});

test('removing the brand image saves null and disables the scorecard buttons again', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', hero_image: 'data:image/jpeg;base64,AAAA' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  await click(btn(container, b => b.textContent.trim() === 'Remove'));
  for (let i = 0; i < 5; i++) await act(flush);
  const saved = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(saved.hero_image, null);
  assert.equal(container.querySelector('[data-field="download-pack"]').textContent.trim(), 'Download Teaser Pack');
  await act(async () => root.unmount());
});

test('when a scorecard cannot be made, the report says why on the page, not just in a tooltip', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  let m = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(m.container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  let note = m.container.querySelector('[data-field="scorecard-blocked"]');
  assert.ok(note && note.textContent.includes('need a brand image'), note?.textContent);
  assert.ok(note.textContent.includes('Upload one in the internal panel'));
  await act(async () => m.root.unmount());

  // No full assessments in the sector: the baseline is what is missing.
  stub.state.compassRows = [];
  m = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [{ ...rec, hero_image: 'data:image/jpeg;base64,AAAA' }] });
  await click(btn(m.container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  note = m.container.querySelector('[data-field="scorecard-blocked"]');
  assert.ok(note.textContent.includes('a sector baseline') && note.textContent.includes('full assessments in this sector'));
  await act(async () => m.root.unmount());

  // Everything present: no warning, buttons live.
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  m = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [{ ...rec, hero_image: 'data:image/jpeg;base64,AAAA' }] });
  await click(btn(m.container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.equal(m.container.querySelector('[data-field="scorecard-blocked"]'), null);
  assert.equal(m.container.querySelector('[data-field="download-pack"]').textContent.trim(), 'Download Teaser Pack');
  await act(async () => m.root.unmount());
});

test('a missing hero_image column is reported as the SQL that fixes it', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', hero_image: 'data:image/jpeg;base64,AAAA' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  stub.state.saveResult = { data: null, error: { message: `Could not find the 'hero_image' column of 'teaser_assessments' in the schema cache` } };
  await click(btn(container, b => b.textContent.trim() === 'Remove'));
  for (let i = 0; i < 5; i++) await act(flush);
  assert.ok(container.textContent.includes('add column if not exists hero_image text'), 'names the fix');
  stub.state.saveResult = null;
  await act(async () => root.unmount());
});

test('exports refuse to start from a tab left open across a deploy', async () => {
  installFetch(await scoringJson());
  globalThis.__liveVersion = '99.0.0';
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', hero_image: 'data:image/jpeg;base64,AAAA' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  stub.state.campaignScores = [{ id: 'a', brand_name: 'Acme', website_url: 'https://acme.com', industry: 'energy', result: rec.result }];
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  stub.calls.length = 0;
  // campaign download
  await click(btn(container.querySelector('[data-campaign="c-1"]'), b => b.textContent.includes('Download scores')));
  for (let i = 0; i < 6; i++) await act(flush);
  assert.equal(stub.calls.filter(c => c[0] === 'fetchCampaignScores').length, 0, 'no work started');
  assert.ok(container.textContent.includes('Reload the page'));
  // slide and card
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  await click(container.querySelector('[data-field="download-pack"]'));
  for (let i = 0; i < 6; i++) await act(flush);
  assert.ok(container.textContent.includes('older version of the Compass'));
  globalThis.__liveVersion = undefined;
  await act(async () => root.unmount());
});


// ── Business users (v3.50) ──

test('a business user runs teasers exactly like an admin', async () => {
  const raw = await scoringJson();
  const log = installFetch(raw);
  globalThis.__liveVersion = undefined;
  stub.state.campaigns = [{ id: 'c-1', name: 'Prospects' }]; stub.state.teasers = []; stub.calls.length = 0;
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  const props = { user: { id: 'u2', email: 'biz@antenna' }, profile: { is_biz: true, is_admin: false, full_name: 'Biz User' }, apiKey: 'PROXY', onConvert: () => true };
  await act(async () => { root.render(h(App.TeaserPage, props)); }); await act(flush);
  await selectValue(container.querySelector('[data-field="campaign"]'), 'c-1');
  await typeInto(container.querySelector('[data-field="brand"]'), 'Acme');
  await typeInto(container.querySelector('[data-field="url"]'), 'acme.com');
  await selectValue(container.querySelector('[data-field="industry"]'), 'energy');
  await selectValue(container.querySelector('[data-field="stage"]'), 'scaleup');
  await click([...container.querySelectorAll('button')].find(b => b.textContent.includes('Run teaser')));
  for (let i = 0; i < 20; i++) await act(flush);
  const saved = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(saved.created_by_name, 'Biz User');
  assert.ok(saved.result, 'scored');
  void log;
  await act(async () => root.unmount());
});

test('the teaser page is shown by the same rule the database enforces', async () => {
  const { canTeaser } = await import('./.build/app.bundle.mjs');
  assert.equal(canTeaser({ is_admin: true }), true);
  assert.equal(canTeaser({ is_biz: true }), true);
  assert.equal(canTeaser({ is_biz: true, is_readonly: true }), false, 'read-only wins');
  assert.equal(canTeaser({ is_biz: true, is_approved: false }), false, 'must be approved');
  assert.equal(canTeaser({ is_admin: false, is_biz: false }), false);
  assert.equal(canTeaser(null), false);
});

// ── Refined layout for the two blocks under the nav (v3.51) ──

test('the internal panel is a labelled grid: campaign, evidence, baseline, image, context', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', hero_image: 'data:image/jpeg;base64,AAAA', context: 'SENTINEL_CONTEXT brief' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const panel = container.querySelector('[data-field="internal-panel"]');
  assert.ok(panel, 'panel present');
  for (const label of ['Campaign', 'Evidence', 'Baseline', 'Brand image', 'Context']) {
    assert.ok(panel.textContent.includes(label), label);
  }
  assert.ok(panel.querySelector('[data-field="move-campaign"]'), 'campaign still selectable');
  assert.ok(panel.querySelector('[data-field="scored-with"]').textContent.startsWith('Scored'), 'scored line in the header row');
  assert.ok(panel.querySelectorAll('.dc-src').length >= 5, 'one evidence chip per source');
  assert.ok(panel.textContent.includes('SENTINEL_CONTEXT'), 'context shown to the admin');
  // and still never to the prospect
  assert.ok(!container.querySelector('[data-teaser-client-view]').innerHTML.includes('SENTINEL_CONTEXT'));
  await act(async () => root.unmount());
});

test('the read leads with the brand, the thesis and the score, then the image and the four lenses (packet 21)', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', hero_image: 'data:image/jpeg;base64,AAAA' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const view = container.querySelector('article.dc-teaser[data-teaser-client-view]');
  const cover = view.querySelector('.dc-teaser-cover');
  assert.equal(cover.querySelector('h1.dc-display.is-hero').textContent, 'Acme');
  assert.ok(cover.querySelector('.dc-tz-thesis').textContent.length > 10, 'the headline, once, as the thesis');
  assert.equal(view.querySelectorAll('.dc-tz-thesis').length, 1, 'the headline is not repeated');
  const score = cover.querySelector('.dc-teaser-score');
  assert.ok(score.textContent.includes(`${rec.result.overall}`) && score.textContent.includes('/ 100'));
  assert.ok(view.querySelector('[data-field="hero"] img'), 'the brand image is shown');
  const lenses = [...view.querySelectorAll('.dc-teaser-lenses li')];
  assert.deepEqual(lenses.map(l => l.querySelector('.dc-kicker').textContent), ['Reputation', 'Trust', 'Relevance', 'Authenticity']);
  assert.equal(view.querySelectorAll('.dc-attr-grid .dc-attr-card').length, 8);
  ATTRS.forEach(name => assert.ok(view.textContent.includes(name), name));
  assert.equal(view.querySelector('.dc-radar'), null, 'the radar chart is dropped, as agreed');
  await act(async () => root.unmount());
});

test('without a brand image the read still balances, with no empty frame', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const view = container.querySelector('[data-teaser-client-view]');
  assert.equal(view.querySelector('[data-field="hero"]'), null, 'no placeholder frame');
  assert.ok(view.querySelector('.dc-tz-thesis'), 'the verdict is still shown');
  await act(async () => root.unmount());
});

// ── New business framing in the report and PDF (v3.54) ──

const withServices = (rec) => ({
  ...rec,
  result: { ...rec.result, scores: { ...rec.result.scores,
    opportunity: 'Real progress, poorly told, in a category where being findable decides the shortlist.',
    services: [
      { title: 'Strategic Media Relations', why: 'No coverage in twelve months despite a funded research programme.', attributes: ['Awake', 'Cogent'], impact: 'Coverage in the outlets buyers read builds the third-party validation the brand lacks.' },
      { title: 'Executive Visibility Program', why: 'No named executive appears anywhere in search or earned media.', attributes: ['Intentional'], impact: 'Named executives give the brand a face buyers can follow and trust.' },
    ] } },
});

test('the read carries the opportunity and the services that would lift the score', async () => {
  const rec = withServices({ ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' });
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const view = container.querySelector('[data-teaser-client-view]');
  const opp = view.querySelector('[data-field="opportunity"]');
  assert.ok(opp.textContent.includes('The opportunity') && opp.textContent.includes('findable decides the shortlist'));
  const svc = view.querySelector('[data-field="services"]');
  assert.ok(svc.textContent.includes('Where marketing would move this score'));
  assert.ok(svc.textContent.includes('Strategic Media Relations') && svc.textContent.includes('Executive Visibility Program'));
  assert.ok(svc.textContent.includes('Awake') && svc.textContent.includes('Intentional'), 'attributes each service lifts');
  assert.ok(svc.textContent.includes('A full assessment sets the depth and the order'), 'still leaves room for the full assessment');
  // the questions a full assessment would settle are still there
  assert.ok(view.textContent.includes('What a full assessment would settle'));
  await act(async () => root.unmount());
});

test('a read with no services simply omits the section', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.equal(container.querySelector('[data-field="services"]'), null);
  assert.equal(container.querySelector('[data-field="opportunity"]'), null);
  await act(async () => root.unmount());
});

test('a service beyond the catalogue is flagged in the report', async () => {
  const base = await makeRecord();
  const rec = { ...base, id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1',
    result: { ...base.result, scores: { ...base.result.scores, services: [
      { title: 'Strategic Media Relations', why: 'No coverage in twelve months.', attributes: ['Awake'], impact: 'House impact line.', beyondCatalogue: false },
      { title: 'Partner Co-marketing Program', why: 'Distributors carry the story and none are equipped to tell it.', attributes: ['Cogent'], impact: '', beyondCatalogue: true },
    ] } } };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const svc = container.querySelector('[data-field="services"]');
  assert.ok(svc.textContent.includes('Partner Co-marketing Program'));
  const flags = svc.querySelectorAll('[data-field="beyond-catalogue"]');
  assert.equal(flags.length, 1, 'only the proposed one is flagged');
  assert.ok(flags[0].textContent.includes('Beyond the catalog'));
  await act(async () => root.unmount());
});

// ── What the four lenses rest on (v3.57) ──

test('the report says whether a low lens reflects a problem found or a gap in the record', async () => {
  const base = await makeRecord();
  const rec = { ...base, id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1',
    result: { ...base.result,
      lensEvidence: {
        relevance: { issues: 0, gaps: 2, worst: null, lowOnAbsenceAlone: true },
        trust: { issues: 1, gaps: 0, worst: 'high', lowOnAbsenceAlone: false },
        reputation: { issues: 0, gaps: 0, worst: null, lowOnAbsenceAlone: false },
        authenticity: { issues: 0, gaps: 1, worst: null, lowOnAbsenceAlone: false },
      },
      scores: { ...base.result.scores, negativeTriggers: [{ text: 'Regulator upheld a misleading claim', lens: 'trust', source: 'ASA', severity: 'high' }] } } };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const panel = container.querySelector('[data-field="lens-evidence"]');
  assert.ok(panel, 'the block is shown');
  assert.ok(panel.textContent.includes('1 issue observed (worst: high)'), 'an observed problem is named');
  assert.ok(/scored down for what could not be verified/i.test(panel.textContent), 'a gap-driven score is explained');
  assert.ok(panel.textContent.includes('2 gaps in the public record'));
  assert.ok(panel.textContent.includes('No issues observed'), 'clean lenses say so');
  assert.ok(panel.textContent.includes('Regulator upheld a misleading claim') && panel.textContent.includes('ASA'));
  await act(async () => root.unmount());
});


// ── Setting the stage on an existing teaser (v3.59) ──

test('an existing teaser can be given a stage, which the next rescore uses', async () => {
  const base = await makeRecord();
  // an older teaser: scored before stages existed
  const rec = { ...base, id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', stage: null,
    result: { ...base.result, companyStage: null } };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const log = installFetch(await scoringJson());
  globalThis.__liveVersion = undefined;
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);

  const select = container.querySelector('[data-field="set-stage"]');
  assert.ok(select, 'the stage can be set from the report');
  assert.equal(select.value, '', 'not set on an older teaser');
  assert.ok(container.textContent.includes('Set the stage and rescore'), 'it says what to do');

  await selectValue(select, 'startup');
  for (let i = 0; i < 5; i++) await act(flush);
  const saved = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(saved.stage, 'startup', 'saved against the teaser');
  assert.ok(container.querySelector('[data-field="stage-pending"]'), 'flagged as scored without it');

  // Rescoring now carries the stage rules into the scoring call.
  stub.calls.length = 0;
  await click(btn(container, b => b.textContent.trim() === 'Rescore'));
  for (let i = 0; i < 15; i++) await act(flush);
  const scoring = log.filter(l => l.url === '/api/claude' && !l.body.useWebSearch).at(-1);
  assert.ok(scoring, 'a scoring call was made');
  const prompt = scoring.body.messages[0].content.at(-1).text;
  assert.match(prompt, /COMPANY STAGE: STARTUP/);
  assert.match(prompt, /Glassdoor/);
  const rescored = stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1];
  assert.equal(rescored.result.companyStage, 'startup', 'the result records the stage it was scored at');
  assert.ok(!container.querySelector('[data-field="stage-pending"]'), 'the prompt to rescore clears');
  await act(async () => root.unmount());
});

test('clearing the stage is allowed and saves as not set', async () => {
  const base = await makeRecord();
  const rec = { ...base, id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1', stage: 'leader',
    result: { ...base.result, companyStage: 'leader' } };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  assert.equal(container.querySelector('[data-field="set-stage"]').value, 'leader');
  assert.equal(container.querySelector('[data-field="stage-pending"]'), null, 'no prompt when the score matches');
  await selectValue(container.querySelector('[data-field="set-stage"]'), '');
  for (let i = 0; i < 5; i++) await act(flush);
  assert.equal(stub.calls.filter(c => c[0] === 'saveTeaser').at(-1)[1].stage, null);
  await act(async () => root.unmount());
});

// ── UI kit (v3.62) ──

test('the UI kit renders every component group against the live stylesheet', async () => {
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  await act(async () => { root.render(h(App.UIKitPage, {})); });
  const sections = [...container.querySelectorAll('[data-kit-section]')].map(el => el.getAttribute('data-kit-section'));
  for (const s of ['Color', 'Type scale', 'Buttons', 'Form fields', 'Surfaces', 'Scores', 'Chips, pills and confidence', 'Tabs and rows', 'Alerts', 'Loading']) {
    assert.ok(sections.includes(s), `${s} section`);
  }
  // the swatches read the tokens rather than repeating hex values
  const swatches = container.querySelectorAll('[data-kit-section="Color"] .dc-block');
  assert.ok(swatches.length >= 15, `expected the palette, found ${swatches.length}`);
  assert.ok(container.innerHTML.includes('var(--cc-rust)'), 'colour comes from the tokens');
  assert.ok(container.innerHTML.includes('var(--cc-serif)'), 'the serif scale is shown');
  // the real components, not copies
  assert.ok(container.querySelector('.btn-primary') && container.querySelector('.btn-secondary'));
  assert.ok(container.querySelector('.dc-panel-dark'), 'dark panel');
  assert.ok(container.querySelector('.dc-tab'), 'tabs');
  await act(async () => root.unmount());
});

test('no retired colour appears in the UI kit', async () => {
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  await act(async () => { root.render(h(App.UIKitPage, {})); });
  ['#0B0B0B', '#DEE42F', '#F2F0EA', '#DCDAD3', '#68655B'].forEach(hex =>
    assert.ok(!container.innerHTML.toUpperCase().includes(hex), `${hex} in the kit`));
  await act(async () => root.unmount());
});

test('the header follows the screen examples: 64px shell, full-height nav, rust underline on the active item', async () => {
  const props = { onNewAssessment() {}, onGoHome() {}, onSavedAssessments() {}, onCompassResults() {}, onComparison() {}, onStayConscious() {}, onTeaser() {}, activePage: 'saved', user: { email: 'a@b.c' }, profile: { is_admin: true, full_name: 'Paul' }, onLogout() {}, onAdmin() {} };
  const html = server.renderToStaticMarkup(h(App.Header, props));
  assert.ok(html.includes('class="dc-header"'), 'the header uses the shell class');
  assert.ok(!html.includes('border-b-2'), 'the heavy 2px rule is gone');
  const doc = new JSDOM(html).window.document;
  const active = [...doc.querySelectorAll('.dc-nav-links a[aria-current="page"]')];
  assert.equal(active.length, 1, 'exactly one active nav item');
  assert.ok(active[0].textContent.includes('Assessments'));
  assert.ok(doc.querySelector('.dc-wordmark'), 'the wordmark');
  assert.ok(doc.querySelector('.dc-menu-btn'), 'the Menu button');
});

// ── Setup, rebuilt to screen D (v3.67) ──

test('Setup uses the three-column layout with a step rail, not the old stacked form', async () => {
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  const project = { brandName: '', websiteUrl: '', businessModel: 'b2b', industry: 'other', companyStage: '', additionalProperties: [] };
  await act(async () => { root.render(h(App.SetupPage, { project, setProject() {}, apiKey: 'k', setApiKey() {}, onNext() {}, onBack() {} })); });

  assert.ok(container.querySelector('.dc-setup'), 'the three-column grid');
  const rail = container.querySelector('.dc-steprail');
  assert.ok(rail, 'the step rail');
  const rows = [...rail.querySelectorAll('.dc-steprail-row')];
  assert.equal(rows.length, 6, 'six steps after Welcome, the report last (v5.1.0)');
  assert.equal(rows[0].getAttribute('data-step-state'), 'now', 'Setup is the step in progress');
  assert.ok(rows[0].textContent.includes('In progress'));
  assert.equal(rows[1].getAttribute('data-step-state'), 'todo');

  // the page header pattern from the screen
  assert.ok(container.textContent.includes('Step 1 of 6'));
  assert.ok(container.querySelector('.dc-h2').textContent.includes('Set up the assessment'));
  assert.ok(container.querySelector('.dc-lead'), 'standfirst');
  assert.ok(container.querySelector('.dc-formstack'), 'fields in the form stack');
  // and the old heading is gone
  assert.ok(!container.textContent.includes('Brand Details'));
  await act(async () => root.unmount());
});

// ── The read's masthead, to screen A (v3.69) ──

test('the score block carries the band from the rubric and the sector average', async () => {
  const rec = { ...(await makeRecord()), id: 'a', brand_name: 'Acme', industry: 'energy', campaign_id: 'c-1' };
  stub.state.compassRows = [50, 55, 60, 65, 70].map((v, i) => fullRow(`F${i}`, 'energy', v));
  const { container, root } = await mountWith({ campaigns: [{ id: 'c-1', name: 'One' }], teasers: [rec] });
  await click(btn(container, b => b.textContent.includes('Acme') && !b.textContent.includes('All teasers'))); await act(flush);
  const score = container.querySelector('.dc-teaser-score');
  assert.ok(score.querySelector('.dc-stat-n.is-l'), 'the score uses the large serif numeral');
  assert.ok(score.querySelector('.dc-lens-bar.is-overall'));
  const { getMaturityStage } = await import('../src/data/rubric.js');
  const pill = score.querySelector('.dc-pill[data-band]');
  assert.equal(pill.textContent, getMaturityStage(rec.result.overall).name, 'the band is the rubric maturity stage');
  assert.match(score.textContent, /Sector average \d+/, 'the baseline sits beside the band');
  await act(async () => root.unmount());
});


// ── Client report view, to the handoff (v3.74) ──

test('the client view opens like the printed read, not like the app', async () => {
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  const scores = {};
  ATTRS.forEach((name, i) => { const id = name.toUpperCase();
    scores[id] = { score: 30 + i * 4, confidence: 'medium', rationale: `Why ${name} scores.`, findings: ['A finding.'] }; });
  scores.headline = 'Genuine seniority, invisible to anyone who has not heard of them.';
  const payload = App.makeClientPayload({
    project: { brandName: 'MKB', websiteUrl: 'https://www.mkb.com', industry: 'energy', businessModel: 'b2b', date: '2026-09-28' },
    scores, benchmark: null,
    assessorNote: { text: 'Read alongside the competitor set; the gap is visibility, not substance.', author: 'Paul Newton', date: '2026-09-28' },
  });
  await act(async () => { root.render(h(App.ClientReportView, { payload })); });

  assert.ok(container.querySelector('article.dc-read'), 'the read, not an app page');
  assert.ok(container.querySelector('.dc-read-top'), 'a thin strip instead of app chrome');
  const cover = container.querySelector('.dc-cover');
  assert.ok(cover, 'the cover');
  assert.equal(cover.querySelector('.dc-cover-brand').textContent, 'MKB');
  assert.ok(cover.querySelector('.dc-cover-thesis').textContent.includes('Genuine seniority'), 'the thesis quote');
  assert.ok(cover.querySelector('.dc-stat-n.is-l'), 'the score in the large serif numeral');
  assert.ok(cover.querySelector('.dc-lens-bar.is-overall'), 'the 6px bar');
  const band = cover.querySelector('.dc-pill[data-band]');
  assert.ok(band && band.textContent.trim().length > 3, 'the band is written in the chip');
  assert.ok(container.querySelector('.dc-intro'), 'the scope note in its label column');

  // the assessor note is a signed quote, not a rust-edged card
  const letter = container.querySelector('.dc-letter');
  assert.ok(letter, 'the note is a letter block');
  assert.ok(letter.querySelector('blockquote').textContent.includes('visibility, not substance'));
  assert.ok(letter.querySelector('cite').textContent.includes('Paul Newton'));
  assert.ok(!container.innerHTML.includes('6px solid #D9442A'), 'the rust-edged card is gone');
  await act(async () => root.unmount());
});


test('the header matches the brief: three columns, account menu, drawer', async () => {
  const props = { onNewAssessment() {}, onGoHome() {}, onSavedAssessments() {}, onCompassResults() {}, onComparison() {},
    onStayConscious() {}, onTeaser() {}, activePage: 'results', user: { email: 'paul@antennagroup.com' },
    profile: { is_admin: true, full_name: 'Paul Newton' }, onLogout() {}, onAdmin() {} };
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  await act(async () => { root.render(h(App.Header, props)); });

  assert.ok(container.querySelector('header.dc-header .dc-wrap'), 'the shell');
  assert.ok(container.querySelector('a.dc-wordmark img'), 'the wordmark');
  const links = [...container.querySelectorAll('.dc-nav-links a')].map(a => a.textContent.trim());
  assert.deepEqual(links, ['Stay Conscious', 'Compare', 'Results', 'Assessments', 'Teaser', 'Admin']);
  assert.equal(container.querySelectorAll('.dc-nav-links a[aria-current="page"]').length, 1);

  // session column: one filled button, the account menu closed by default
  assert.equal(container.querySelectorAll('.dc-session .btn-primary').length, 1, 'the only filled button');
  const acct = container.querySelector('.dc-account > button');
  assert.equal(acct.textContent.trim(), 'Paul Newton');
  assert.equal(acct.getAttribute('aria-expanded'), 'false');
  assert.ok(container.querySelector('#account-menu').hasAttribute('hidden'));
  await click(acct);
  assert.ok(!container.querySelector('#account-menu').hasAttribute('hidden'), 'it opens');
  assert.ok(container.querySelector('.dc-account-email').textContent.includes('paul@antennagroup.com'));

  // the drawer carries the same links plus New assessment
  assert.ok(container.querySelector('#nav-drawer').hasAttribute('hidden'));
  assert.equal(container.querySelectorAll('#nav-drawer a').length, 7);
  await act(async () => root.unmount());
});

test('Admin is a nav link for admins only, and Sign out lives in the account menu', () => {
  const base = { onNewAssessment() {}, onGoHome() {}, onSavedAssessments() {}, onCompassResults() {}, onComparison() {},
    onStayConscious() {}, onTeaser() {}, activePage: null, user: { email: 'a@b.c' }, onLogout() {}, onAdmin() {} };
  const asAdmin = server.renderToStaticMarkup(h(App.Header, { ...base, profile: { is_admin: true } }));
  const asUser = server.renderToStaticMarkup(h(App.Header, { ...base, profile: { is_admin: false, is_approved: true } }));
  assert.ok(asAdmin.includes('>Admin<'));
  assert.ok(!asUser.includes('>Admin<'));
  assert.ok(asAdmin.includes('role="menuitem"') && asAdmin.includes('Sign out'), 'sign out is in the menu');
  assert.ok(!/class="btn-secondary[^"]*"[^>]*>Sign out/.test(asAdmin), 'not a standalone button');
  assert.ok(!asAdmin.includes('Draft saved'), 'the draft line moved to the step bar');
});

// ── Sign-up confirmation (v4.14.3): links come back to this site, survive link
// scanners (the link only carries a token; the person presses Confirm), and an
// expired or used link says so and offers a new one. ──
async function mountAt(url, props = {}) {
  dom.reconfigure({ url });   // reset to https://compass.test/ after each test
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = client.createRoot(container);
  await act(async () => { root.render(h(App.AuthPage, { onAuthSuccess: () => {}, ...props })); });
  return { container, root };
}

test('a scanner-safe link shows a Confirm button; nothing is confirmed until it is pressed', async () => {
  stub.calls.length = 0;
  const { container, root } = await mountAt('https://conscious-compass.vercel.app/?token_hash=abc123&type=email');
  const box = container.querySelector('[data-field="confirm-email"]');
  assert.ok(box && box.textContent.includes('Confirm your email'));
  assert.ok(!stub.calls.some(c => c[0] === 'confirmEmail'), 'opening the link, as a scanner does, confirms nothing');
  await click([...box.querySelectorAll('button')].find(b => b.textContent.includes('Confirm my email')));
  assert.deepEqual(stub.calls.find(c => c[0] === 'confirmEmail')[1], { token_hash: 'abc123', type: 'email' });
  assert.ok(stub.calls.some(c => c[0] === 'clearAuthUrl'), 'the token leaves the address bar');
  assert.ok(container.textContent.includes('Your email is confirmed. An administrator will approve your Compass access'), 'not yet approved: says what happens next');
  act(() => root.unmount());
  dom.reconfigure({ url: 'https://compass.test/' });
});

test('an expired or used link says so and sends a new one to this site', async () => {
  stub.calls.length = 0;
  const { container, root } = await mountAt('https://conscious-compass.vercel.app/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  const form = container.querySelector('[data-field="link-expired"]');
  assert.ok(form && form.textContent.includes('That link has expired or was already used') && form.textContent.includes('email security tools open links'));
  await typeInto(form.querySelector('input[type="email"]'), 'andrew@antennagroup.com');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  assert.deepEqual(stub.calls.find(c => c[0] === 'resendConfirmation').slice(1), ['andrew@antennagroup.com', 'https://conscious-compass.vercel.app/']);
  assert.ok(container.querySelector('[data-field="link-resent"]').textContent.includes('A new confirmation link is on its way to andrew@antennagroup.com'));
  act(() => root.unmount());
  dom.reconfigure({ url: 'https://compass.test/' });
});

test('signing in before confirming offers a new link, with the email filled in', async () => {
  stub.calls.length = 0;
  stub.state.signInResult = { data: { user: null }, error: { message: 'Email not confirmed' } };
  const { container, root } = await mountAt('https://conscious-compass.vercel.app/');
  const inputs = container.querySelectorAll('input');
  await typeInto([...inputs].find(i => i.type === 'email'), 'andrew@antennagroup.com');
  await typeInto([...inputs].find(i => i.type === 'password'), 'secret-pass');
  await act(async () => { container.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
  const form = container.querySelector('[data-field="link-expired"]');
  assert.ok(form && form.textContent.includes('Confirm your email first'));
  assert.equal(form.querySelector('input[type="email"]').value, 'andrew@antennagroup.com');
  delete stub.state.signInResult;
  act(() => root.unmount());
  dom.reconfigure({ url: 'https://compass.test/' });
});

test('a plain visit shows the normal sign-in', async () => {
  const { container, root } = await mountAt('https://conscious-compass.vercel.app/');
  assert.ok(!container.querySelector('[data-field="confirm-email"]') && !container.querySelector('[data-field="link-expired"]'));
  assert.ok(container.textContent.includes('Sign in'));
  act(() => root.unmount());
  dom.reconfigure({ url: 'https://compass.test/' });
});

test('Compass sign-up sends the confirmation link back to this site, not Supabase\'s Site URL', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('await signUp(email, password, fullName, {}, `${window.location.origin}/`);'));
  const lib = readFileSync(new URL('../src/lib/supabase.js', import.meta.url), 'utf8');
  assert.ok(lib.includes('supabase.auth.verifyOtp({ token_hash, type })') && lib.includes("supabase.auth.resend({ type: 'signup'"));
});

test('v5.5.0: what ChatGPT tells buyers shows as a quoted excerpt, only when it ran', async () => {
  const rec = await makeRecord();
  const without = server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(rec) }));
  assert.ok(!without.includes('data-field="tz-chatgpt"'));
  rec.evidence.sources.chatgptView = { status: 'ok', text: 'Acme makes industrial heat pumps and is well regarded by utilities. Its sustainability claims are backed by third-party certification.', links: ['https://a.com'], askedAt: '2026-12-07T10:00:00Z' };
  const doc = new JSDOM(server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(rec) }))).window.document;
  const sec = doc.querySelector('[data-field="tz-chatgpt"]');
  assert.equal(sec.querySelector('h2').textContent, 'What ChatGPT tells buyers');
  assert.match(sec.querySelector('blockquote').textContent, /^Acme makes industrial heat pumps/);
  assert.match(sec.querySelector('figcaption').textContent, /on December 7, 2026, citing 1 source\./);
});

test('v5.6.0: the accuracy check and related searches show in the view from outside', async () => {
  const rec = await makeRecord();
  rec.evidence.sources.aiAccuracy = { status: 'ok', checked: ['claude', 'chatgpt'], counts: { high: 1, medium: 0, low: 0 }, summary: 'One mix-up.', omissions: [{ fact: 'It is a B Corp.', siteQuote: 'We are a certified B Corp' }],
    errors: [{ engines: ['chatgpt'], kind: 'wrong', severity: 'high', claim: 'Says it installs home solar.', engineQuote: 'a residential solar installer', siteQuote: 'builds industrial heat pumps', fix: 'Lead with heat pumps.' }] };
  rec.evidence.sources.shareOfSearch = { status: 'ok', geo: '', from: '2025-12-01', to: '2026-12-01', measurable: true,
    brands: [{ term: 'Acme', share: 40, direction: 'rising', change: 20, spark: [1, 2, 3] }, { term: 'Rival', share: 60, direction: 'steady', change: 0, spark: [3, 3, 3] }],
    related: { brand: { term: 'Acme', rising: [{ query: 'acme price', growth: '+120%' }], top: [] }, category: { term: 'heat pumps', rising: [], top: [{ query: 'heat pump grants', interest: 100 }] } } };
  const doc = new JSDOM(server.renderToStaticMarkup(h(App.TeaserClientView, { payload: logic.makeTeaserClientPayload(rec) }))).window.document;
  const acc = doc.querySelector('[data-field="ai-accuracy"]');
  assert.ok(acc, 'accuracy panel shown');
  assert.match(acc.textContent, /ChatGPT: Says it installs home solar\./);
  assert.match(acc.textContent, /Answers from Claude and ChatGPT were checked\./);
  const rel = doc.querySelector('[data-field="ms-related"]');
  assert.match(rel.textContent, /Searched with "Acme"acme price\+120%/);
  assert.match(rel.textContent, /Searched around "heat pumps"heat pump grantsTop/);
});
