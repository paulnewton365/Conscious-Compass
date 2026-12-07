// v5.4.0: share of search, paid media and green claims risk.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as m from '../src/lib/marketSignals.js';
import { trends, googleAds } from '../api/outside-in.js';
import { buildRequest } from '../api/media-audit.js';

const day = (d) => Math.floor(Date.parse(d) / 1000);

test('share of search: shares of the total, direction across the year, one market maps to a geo', () => {
  assert.equal(m.geoFor('United States'), 'US');
  assert.equal(m.geoFor('United States, Europe'), '');
  assert.deepEqual(m.trendsTerms('Quaise', ['Fervo', 'quaise', '', 'Eavor', 'Sage', 'XGS', 'Extra']), ['Quaise', 'Fervo', 'Eavor', 'Sage', 'XGS']);
  const rows = Array.from({ length: 52 }, (_, i) => ({ timestamp: String(day('2026-01-01') + i * 7 * 86400), values: [{ query: 'Quaise', extracted_value: i < 13 ? 10 : i > 38 ? 30 : 20 }, { query: 'Fervo', extracted_value: 60 }] }));
  const t = m.shapeTrends({ interest_over_time: { timeline_data: rows } }, ['Quaise', 'Fervo'], { geo: 'US' });
  assert.equal(t.brands[0].share + t.brands[1].share, 100);
  assert.ok(t.brands[1].share > t.brands[0].share);
  assert.equal(t.brands[0].direction, 'rising');
  assert.equal(t.brands[1].direction, 'steady');
  assert.equal(t.from, '2026-01-01');
  assert.match(m.trendsText(t), /Quaise ranks 2 of 2 for share of search/);
  assert.match(m.trendsPromptBlock(t), /AWARE and AWAKE/);
  const flat = m.shapeTrends({ interest_over_time: { timeline_data: [{ timestamp: '1', values: [{ query: 'A', extracted_value: 0 }] }] } }, ['A']);
  assert.equal(flat.measurable, false);
  assert.equal(m.shapeTrends({}, ['A']), null);
});

test('paid media: Google ads counted by format and recency; the Perplexity read needs a link or a message to be confirmed', () => {
  const now = Date.parse('2026-12-07');
  const g = m.shapeGoogleAds({ search_information: { total_results: 3 }, ad_creatives: [
    { format: 'text', target_domain: 'quaise.energy', first_shown: day('2026-01-01'), last_shown: day('2026-12-01'), total_days_shown: 300, ad_creative_id: 'c1', advertiser_id: 'a1', details_link: 'https://adstransparency.google.com/x' },
    { format: 'video', target_domain: 'quaise.energy', first_shown: day('2026-06-01'), last_shown: day('2026-07-01') },
    { format: 'image', target_domain: 'other.com', first_shown: day('2026-06-01'), last_shown: day('2026-12-05') },
  ] }, { domain: 'quaise.energy', now });
  assert.equal(g.sampled, 2, 'ads for another domain are left out');
  assert.deepEqual(g.formats, { text: 1, image: 0, video: 1 });
  assert.equal(g.active, 1);
  assert.equal(g.first, '2026-01-01');
  assert.deepEqual(g.recentText, [{ id: 'c1', advertiserId: 'a1' }]);
  assert.equal(m.adWords({ ad_creatives: [{ title: 'Geothermal anywhere', snippet: 'Drill deeper with millimeter waves' }] }), 'Geothermal anywhere | Drill deeper with millimeter waves');
  const p = m.normalizePaid({ platforms: [{ platform: 'Meta', status: 'active', adsSeen: '', since: '', libraryUrl: '', messages: [], audiences: '', note: '' }, { platform: 'LinkedIn', status: 'recent', adsSeen: 'about 6', since: '2026-08', libraryUrl: 'https://www.linkedin.com/ad-library/x', messages: ['Firm power, anywhere'], audiences: 'utility executives', note: '' }], themes: ['firm power'], purposeInPaid: 'present', messageFit: 'partly', fitNote: 'The ads sell reliability; the site leads on climate.', summary: 'S' });
  assert.equal(p.platforms[0].status, 'unknown', 'an active claim with nothing to show is not confirmed');
  assert.equal(p.platforms[1].status, 'recent');
  const text = m.paidText({ google: { ...g, messages: ['Geothermal anywhere'] }, social: p });
  assert.match(text, /GOOGLE \(Search, YouTube, Maps, Shopping\): 3 ads in the library/);
  assert.match(m.paidPromptBlock({ google: g, social: p }), /COGENT/);
  const client = m.clientMarketSignals({ paid: { google: { ...g, messages: ['x'] }, social: p } });
  assert.equal(client.paid.social.platforms[1].platform, 'LinkedIn');
  assert.ok(!('recentText' in client.paid.google), 'internal ids stay out of the client report');
});

test('green claims: only claims quoted from the text survive; counts and overall risk follow', () => {
  const site = 'We are a carbon neutral company. Our drilling is eco-friendly. We will reach net zero by 2040.';
  const g = m.normalizeGreenClaims({ claims: [
    { quote: 'We are a carbon neutral company', type: 'carbon', risk: 'high', why: 'Rests on offsets', support: 'none on the page', fix: 'Say how and by how much emissions fall.' },
    { quote: 'Our drilling is eco-friendly', type: 'generic', risk: 'high', why: 'Generic claim', support: 'none on the page', fix: 'Name the specific benefit.' },
    { quote: 'Our turbines are 100% recyclable', type: 'product attribute', risk: 'medium', why: 'Not on the page', support: '', fix: '' },
    { quote: 'net zero by 2040', type: 'future target', risk: 'weird', why: 'No plan', support: '', fix: '' },
  ], summary: 'Several vague claims.' }, site);
  assert.deepEqual(g.claims.map(c => c.quote), ['We are a carbon neutral company', 'Our drilling is eco-friendly', 'net zero by 2040']);
  assert.deepEqual(g.counts, { high: 2, medium: 1, low: 0 });
  assert.equal(g.overall, 'high');
  assert.match(m.greenClaimsText(g), /not legal advice/);
  assert.match(m.greenClaimsPromptBlock(g), /REFLECTIVE/);
  const none = m.normalizeGreenClaims({ claims: [], summary: 'None.' }, site);
  assert.equal(none.overall, 'none');
  const prompt = m.greenClaimsPrompt({ brand: 'Q', url: 'https://q.com', businessModel: 'b2b', text: site });
  assert.match(prompt, /27 September 2026/);
  assert.match(prompt, /sells mainly to businesses/);
  assert.ok(!/[—–]/.test(prompt));
});

test('server: Trends and the ads library through SerpApi; no ads is an empty answer', async () => {
  let url = '';
  const ok = (o) => ({ ok: true, status: 200, json: async () => o });
  await trends(['Quaise', 'Fervo'], { geo: 'US', key: 'k', fetchImpl: async (u) => { url = String(u); return ok({ interest_over_time: {} }); } });
  assert.match(url, /engine=google_trends/); assert.match(url, /q=Quaise%2CFervo/); assert.match(url, /data_type=TIMESERIES/); assert.match(url, /geo=US/);
  await googleAds('quaise.energy', { key: 'k', fetchImpl: async (u) => { url = String(u); return ok({ ad_creatives: [] }); } });
  assert.match(url, /engine=google_ads_transparency_center/); assert.match(url, /text=quaise\.energy/);
  const none = await googleAds('x.com', { key: 'k', fetchImpl: async () => ok({ error: "Google Ads Transparency Center hasn't returned any results for this query." }) });
  assert.deepEqual(none.body.ad_creatives, []);
  assert.equal((await trends(['A'], { key: '' })).notConfigured, true);
  const r = buildRequest({ kind: 'paid', brand: 'Q', url: 'https://q.com' });
  assert.equal(r.response_format.json_schema.name, 'paid_media');
  assert.match(r.input, /LinkedIn Ad Library/);
});

test('the app wires all three into the steps, scoring, the report and the teaser', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  for (const f of ['oi-run-green', 'ms-run-trends', 'ms-run-paid']) assert.match(app, new RegExp(`data-field="${f}"`));
  assert.match(app, /greenClaimsPromptBlock\(scoringInputs\.website\.greenClaims\)/);
  assert.match(app, /trendsPromptBlock\(scoringInputs\.earnedMedia\.shareOfSearch\)/);
  assert.match(app, /\{data\.greenClaims && <GreenClaimsPanel/);
  const teaser = readFileSync(new URL('../src/lib/teaser.js', import.meta.url), 'utf8');
  assert.match(teaser, /shareOfSearch: \(\) => runShareOfSearch\(input\)/);
  assert.match(teaser, /greenClaims: \(\) => runGreenClaims\(input\)/);
});
