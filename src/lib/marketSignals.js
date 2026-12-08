// Share of search, paid media and green claims risk (v5.4.0).
//
// - Share of search: Google Trends interest for the brand and up to four
//   competitors over twelve months (SerpApi), as each one's share of the
//   total and whether it is rising or falling.
// - Paid media: the ads a brand runs through Google (Search, YouTube, Maps,
//   Shopping, Play) from the Google Ads Transparency Center (SerpApi), and a
//   Perplexity read of the Meta and LinkedIn ad libraries.
// - Green claims risk: Claude reads the brand's own website text, quotes each
//   environmental claim word for word and rates its risk against the US FTC
//   Green Guides, the EU rules in force from 27 September 2026 and the UK
//   Green Claims Code. A claim whose quote is not in the text is dropped.
//
// Pure functions only: shaping, prompts, texts, scoring blocks and what the
// client report may show.

import { readJsonLoose } from './outsideIn.js';
import { clientAiAccuracy } from './aiAccuracy.js';

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const tidy = (s, n) => clip(String(s ?? '').replace(/[—–]/g, '-'), n);
const link = (u) => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim().slice(0, 400) : '');
const DAY = 86400000;
const isoDay = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : null);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ── Share of search ──
export const TRENDS_MAX_TERMS = 5;
// Priority markets from Setup, mapped to a Google Trends geo. Anything else,
// or several markets, reads worldwide.
const GEOS = { 'united states': 'US', usa: 'US', us: 'US', america: 'US', 'united kingdom': 'GB', uk: 'GB', britain: 'GB', england: 'GB', canada: 'CA', australia: 'AU', germany: 'DE', france: 'FR', spain: 'ES', italy: 'IT', netherlands: 'NL', ireland: 'IE', india: 'IN', japan: 'JP', singapore: 'SG', brazil: 'BR', mexico: 'MX', sweden: 'SE', norway: 'NO', denmark: 'DK' };
export function geoFor(markets = '') {
  const list = String(markets || '').split(/,|;|\band\b/i).map(s => s.trim().toLowerCase()).filter(Boolean);
  return list.length === 1 && GEOS[list[0]] ? GEOS[list[0]] : '';
}
export function trendsTerms(brand, competitors = []) {
  const seen = new Set();
  return [brand, ...competitors].map(t => clip(t, 60)).filter(t => { const k = t.toLowerCase(); if (!t || seen.has(k)) return false; seen.add(k); return true; }).slice(0, TRENDS_MAX_TERMS);
}
// SerpApi's interest_over_time.timeline_data: [{ timestamp, values: [{ query, extracted_value }] }].
export function shapeTrends(body = {}, terms = [], { geo = '' } = {}) {
  const rows = Array.isArray(body?.interest_over_time?.timeline_data) ? body.interest_over_time.timeline_data : [];
  if (!rows.length) return null;
  const series = terms.map(term => rows.map(r => {
    const v = (r.values || []).find(x => String(x.query || '').toLowerCase() === term.toLowerCase()) || (r.values || [])[terms.indexOf(term)];
    return Number(v?.extracted_value ?? 0) || 0;
  }));
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const totals = series.map(avg);
  const sum = totals.reduce((a, b) => a + b, 0);
  const q = Math.max(1, Math.floor(rows.length / 4));
  const brands = terms.map((term, i) => {
    const s = series[i];
    const first = avg(s.slice(0, q)); const last = avg(s.slice(-q));
    const change = first > 0 ? Math.round(((last - first) / first) * 100) : (last > 0 ? 100 : 0);
    return {
      term, share: sum > 0 ? Math.round((totals[i] / sum) * 100) : 0, interest: Math.round(totals[i] * 10) / 10,
      direction: totals[i] < 1 ? 'flat' : change >= 15 ? 'rising' : change <= -15 ? 'falling' : 'steady', change,
      // Twelve points or so, for a small line.
      spark: s.filter((_, k) => k % Math.max(1, Math.round(s.length / 12)) === 0).slice(0, 13),
    };
  });
  return {
    brands, geo, measurable: sum >= 1,
    from: isoDay(Number(rows[0]?.timestamp) * 1000) || null, to: isoDay(Number(rows.at(-1)?.timestamp) * 1000) || null,
  };
}
// What people search around the brand and its category (v5.6.0). SerpApi's
// related_queries: top [{ query, extracted_value }] (0 to 100, relative) and
// rising [{ query, value: '+250%' | 'Breakout', extracted_value }].
export const RELATED_MAX = 8;
export function shapeRelated(rel = {}, term = '') {
  const seen = new Set([String(term).toLowerCase()]);
  const keep = (q) => { const k = clip(q, 80).toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; };
  const rising = (Array.isArray(rel?.rising) ? rel.rising : []).filter(x => keep(x?.query)).slice(0, RELATED_MAX)
    .map(x => ({ query: clip(x.query, 80), growth: /breakout/i.test(String(x.value || '')) || Number(x.extracted_value) >= 5000 ? 'Breakout' : `+${Math.round(Number(x.extracted_value) || 0)}%` }));
  const top = (Array.isArray(rel?.top) ? rel.top : []).filter(x => keep(x?.query)).slice(0, RELATED_MAX)
    .map(x => ({ query: clip(x.query, 80), interest: Math.round(Number(x.extracted_value) || 0) }));
  return { term: clip(term, 60), top, rising };
}
// One short phrase a buyer would type to find companies like the brand.
export const categoryTermPrompt = (brand, url) => `What 2 to 4 word phrase would a buyer type into Google to find companies like ${brand} (${url}), without naming any company? Answer with the phrase only, lower case, no quotes.`;
export const cleanCategoryTerm = (raw) => {
  const t = clip(String(raw || '').split('\n')[0].replace(/["'.]/g, ''), 60).toLowerCase();
  return t.split(' ').length >= 1 && t.split(' ').length <= 5 && t.length >= 3 ? t : '';
};
export function relatedLines(rel) {
  if (!rel) return [];
  const out = [];
  [rel.brand, rel.category].filter(Boolean).forEach((r, i) => {
    const what = i === 0 && rel.brand ? `with "${r.term}"` : `around "${r.term}"`;
    if (r.rising.length) out.push(`Rising searches ${what}: ${r.rising.map(x => `${x.query} (${x.growth})`).join('; ')}.`);
    if (r.top.length) out.push(`Top searches ${what}: ${r.top.map(x => x.query).join('; ')}.`);
    if (!r.rising.length && !r.top.length) out.push(`Too little search ${what} for Google Trends to list related searches.`);
  });
  return out;
}
export const TREND_WORDS = { rising: 'Rising', falling: 'Falling', steady: 'Steady', flat: 'Too little to measure' };
export function trendsText(t, { ranAt = null } = {}) {
  if (!t) return '';
  const b0 = t.brands[0];
  const lines = [`[Share of search (Google Trends via SerpApi, ${t.geo || 'worldwide'}, ${t.from} to ${t.to}${ranAt ? `, run ${String(ranAt).slice(0, 10)}` : ''}).]`];
  if (!t.measurable) lines.push('Search interest for every name was too low for Google Trends to measure.');
  t.brands.forEach(b => lines.push(`- ${b.term}: ${b.share}% of search interest, ${TREND_WORDS[b.direction].toLowerCase()}${b.direction !== 'flat' ? ` (${b.change > 0 ? '+' : ''}${b.change}% across the year)` : ''}`));
  if (b0 && t.brands.length > 1) {
    const rank = [...t.brands].sort((a, b) => b.share - a.share).findIndex(b => b.term === b0.term) + 1;
    lines.push(`${b0.term} ranks ${rank} of ${t.brands.length} for share of search.`);
  }
  const rel = relatedLines(t.related);
  if (rel.length) lines.push('', ...rel);
  return lines.join('\n');
}
export function trendsPromptBlock(t) {
  if (!t) return '';
  return `SHARE OF SEARCH (Google Trends, twelve months, ${t.geo || 'worldwide'}): ${t.brands.map(b => `${b.term} ${b.share}% (${TREND_WORDS[b.direction].toLowerCase()})`).join('; ')}.${t.measurable ? '' : ' Interest was too low to measure for every name; treat that as low awareness, not as no evidence.'}
Use it for AWARE and AWAKE (is the brand known and sought out, and gaining or losing ground against its category?) and for relevance. Share of search tracks awareness and demand, not quality; a small brand in a niche category can be strong with a small share. Count it once.${relatedLines(t.related).length ? `
WHAT PEOPLE SEARCH (Google Trends related searches, twelve months): ${relatedLines(t.related).join(' ')}
Use these for relevance and SENTIENT: does the brand's own story answer what people are searching for now, especially the rising searches? Searches paired with the brand name show what people want to know about it (price, reviews, jobs, a controversy). Say which rising searches the brand speaks to and which it misses.` : ''}`;
}

// ── Paid media ──
// Google Ads Transparency Center results from SerpApi.
export function shapeGoogleAds(body = {}, { domain = '', now = Date.now() } = {}) {
  const list = Array.isArray(body?.ad_creatives) ? body.ad_creatives : [];
  const dom = String(domain || '').replace(/^www\./, '').toLowerCase();
  const ads = list.filter(a => !dom || !a.target_domain || String(a.target_domain).toLowerCase().includes(dom.split('.')[0]));
  const formats = { text: 0, image: 0, video: 0 };
  ads.forEach(a => { const f = String(a.format || '').toLowerCase(); if (formats[f] != null) formats[f]++; });
  const lastMs = ads.reduce((m, a) => Math.max(m, Number(a.last_shown || 0) * 1000), 0);
  const firstMs = ads.reduce((m, a) => (a.first_shown ? Math.min(m, Number(a.first_shown) * 1000) : m), Infinity);
  const active = ads.filter(a => a.last_shown && now - Number(a.last_shown) * 1000 <= 14 * DAY).length;
  const advertisers = [...new Set(ads.map(a => a.advertiser).filter(Boolean))].slice(0, 3);
  return {
    total: Number(body?.search_information?.total_results) || ads.length, sampled: ads.length, active, formats, advertisers,
    first: Number.isFinite(firstMs) ? isoDay(firstMs) : null, last: isoDay(lastMs || null),
    longest: ads.reduce((m, a) => Math.max(m, Number(a.total_days_shown || 0)), 0),
    recentText: ads.filter(a => String(a.format).toLowerCase() === 'text').sort((a, b) => Number(b.last_shown || 0) - Number(a.last_shown || 0)).slice(0, 4).map(a => ({ id: a.ad_creative_id, advertiserId: a.advertiser_id })),
    examples: ads.slice(0, 6).map(a => ({ format: String(a.format || '').toLowerCase(), first: isoDay(Number(a.first_shown) * 1000), last: isoDay(Number(a.last_shown) * 1000), days: Number(a.total_days_shown) || null, url: link(a.details_link) })),
  };
}
// The words of a text ad, from the Ad Details endpoint: any of its text fields.
export function adWords(body = {}) {
  const pick = (o) => ['title', 'headline', 'snippet', 'description', 'body', 'text', 'long_headline'].map(k => o?.[k]).filter(v => typeof v === 'string' && v.trim());
  const items = Array.isArray(body?.ad_creatives) ? body.ad_creatives : [body?.ad_creative || body];
  const words = items.flatMap(pick).map(s => tidy(s, 200));
  return [...new Set(words)].slice(0, 4).join(' | ');
}

const s = { type: 'string' };
const ob = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items) => ({ type: 'array', items });
export const PAID_STATUS = ['active', 'recent', 'none', 'unknown'];
export const MESSAGE_FIT = ['matches', 'partly', 'different', 'unknown'];
export const PAID_SCHEMA = ob({
  platforms: arr(ob({ platform: { type: 'string', enum: ['Meta', 'LinkedIn'] }, status: { type: 'string', enum: PAID_STATUS }, adsSeen: s, since: s, libraryUrl: s, messages: arr(s), audiences: s, note: s })),
  themes: arr(s),
  purposeInPaid: { type: 'string', enum: ['leads', 'present', 'absent', 'unknown'] },
  messageFit: { type: 'string', enum: MESSAGE_FIT },
  fitNote: s,
  summary: s,
});
export function paidPrompt({ brand, url, siteSummary = '' }) {
  return `Find what ${brand} (${url}) is advertising right now on Meta (Facebook and Instagram) and LinkedIn. Open the public Meta Ad Library (facebook.com/ads/library, search the brand's page, all ads, all countries) and the LinkedIn Ad Library (linkedin.com/ad-library, search the company). Report only what those libraries, or reporting about the brand's campaigns, actually show.

For each of Meta and LinkedIn: status (active if ads are running now, recent if ads ran in the last six months, none if the library shows none, unknown if you could not open it), how many ads you saw (as shown, for example "about 12"), the earliest start date shown, the library link, up to three of the main messages in the ads' own words, who the ads appear to target, and a note on anything you could not see.
Then: the main themes across the paid messages; whether the brand's purpose or mission leads the paid messages, is present, or is absent; and whether the paid messages match the story the brand tells on its own website${siteSummary ? ` (summarized here: ${clip(siteSummary, 600)})` : ''}: matches, partly, different, or unknown, with one sentence saying why.
Summary: two sentences on what the brand pays to say and whether it fits the rest of its story.

These libraries are hard to read from search, so say so where you are unsure. Never invent an ad, a count or a message. US English, no em dashes.`;
}
export function normalizePaid(raw) {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const strs = (a, n, len) => (Array.isArray(a) ? a.map(x => tidy(x, len)).filter(Boolean).slice(0, n) : []);
  const out = {
    platforms: ['Meta', 'LinkedIn'].map(name => {
      const p = (Array.isArray(r.platforms) ? r.platforms : []).find(x => x?.platform === name);
      if (!p) return null;
      const status = PAID_STATUS.includes(p.status) ? p.status : 'unknown';
      return { platform: name, status: (status === 'active' || status === 'recent') && !link(p.libraryUrl) && !(p.messages || []).length ? 'unknown' : status, adsSeen: tidy(p.adsSeen, 30), since: tidy(p.since, 30), libraryUrl: link(p.libraryUrl), messages: strs(p.messages, 3, 200), audiences: tidy(p.audiences, 160), note: tidy(p.note, 220) };
    }).filter(Boolean),
    themes: strs(r.themes, 5, 60),
    purposeInPaid: ['leads', 'present', 'absent', 'unknown'].includes(r.purposeInPaid) ? r.purposeInPaid : 'unknown',
    messageFit: MESSAGE_FIT.includes(r.messageFit) ? r.messageFit : 'unknown',
    fitNote: tidy(r.fitNote, 300),
    summary: tidy(r.summary, 500),
  };
  return out.platforms.length || out.summary ? out : null;
}
export const PAID_STATUS_WORDS = { active: 'Running now', recent: 'In the last six months', none: 'None found', unknown: 'Not confirmed' };
export const FIT_WORDS = { matches: 'Matches the website story', partly: 'Partly matches the website story', different: 'Tells a different story from the website', unknown: 'Fit not confirmed' };
export const PURPOSE_PAID_WORDS = { leads: 'Purpose leads the ads', present: 'Purpose appears in the ads', absent: 'Purpose is absent from the ads', unknown: 'Purpose not confirmed' };
export function paidPromptBlock({ google = null, social = null } = {}, edited = null) {
  if (!google && !social) return '';
  const parts = [];
  if (google) parts.push(`Google ads: ${google.total ? `${google.total} in the library, ${google.active} recent, ${google.formats.text} text / ${google.formats.image} image / ${google.formats.video} video` : 'none in the library'}${google.messages?.length ? `; recent text ads say: ${google.messages.map(m => `"${clip(m, 120)}"`).join('; ')}` : ''}.`);
  for (const p of social?.platforms || []) parts.push(`${p.platform}: ${PAID_STATUS_WORDS[p.status].toLowerCase()}${p.messages.length ? `; messages: ${p.messages.map(m => `"${clip(m, 120)}"`).join('; ')}` : ''}.`);
  if (social) parts.push(`${PURPOSE_PAID_WORDS[social.purposeInPaid]}; ${FIT_WORDS[social.messageFit].toLowerCase()}${social.fitNote ? ` (${social.fitNote})` : ''}.`);
  if (edited && !String(edited).startsWith('[Paid media')) parts.push(`The assessor corrected the read: ${clip(edited, 1200)}`);
  return `PAID MEDIA (Google Ads Transparency Center, and a Perplexity read of the Meta and LinkedIn ad libraries, lighter confidence):\n${parts.join('\n')}
Use it for COGENT (does what the brand pays to say match what it says everywhere else?), INTENTIONAL (does the purpose survive into paid, where budget shows priorities?) and ATTENTIVE. No paid activity is not a weakness in itself; a paid story that contradicts the website is. Count it once.`;
}

// ── Green claims risk ──
export const CLAIM_TYPES = ['generic', 'carbon', 'future target', 'comparative', 'label or certification', 'product attribute', 'other'];
export const RISK_LEVELS = ['high', 'medium', 'low'];
export function greenClaimsPrompt({ brand, url, businessModel = '', markets = '', text }) {
  return `You are a careful sustainability-communications reviewer at a marketing agency (not a lawyer). Read the website text of ${brand} (${url}) below and find every environmental or sustainability claim: statements about climate, carbon, emissions, net zero, renewable or clean energy, sustainability, being green or eco-friendly, recyclability, biodegradability, nature, water, or certifications and labels.

For each claim (up to 15, most significant first):
- quote: the claim copied word for word from the text, no more than 30 words. If you cannot quote it exactly, leave it out.
- type: one of ${CLAIM_TYPES.join(', ')}.
- risk: high, medium or low, judged against the US FTC Green Guides, the EU rules on environmental claims in force from 27 September 2026 (the Empowering Consumers for the Green Transition Directive, which bans generic claims such as "eco-friendly" or "climate neutral" without recognized excellent performance, carbon-neutral claims that rest on offsets, and future targets without a detailed, independently verified plan), and the UK CMA Green Claims Code. High: vague or absolute with no support, offset-based neutrality, or a future target with no plan. Medium: specific but the support is not visible on the page. Low: specific, qualified and supported on the page (data, scope, a named certification or a link).
- why: one sentence on what makes it risky or safe.
- support: what evidence the page itself shows for it (data, a standard, a certification, a link), or "none on the page".
- fix: one sentence on how to make it safe, in plain words.
Then: overall: high, medium or low; and summary: two sentences on the brand's claims risk overall. ${businessModel === 'b2b' ? 'The brand sells mainly to businesses: the EU and UK consumer rules apply less directly, but the same claims still carry reputational and investor risk; say so where it matters.' : ''}${markets ? ` Its priority markets are ${clip(markets, 120)}.` : ''}
If there are no environmental claims, return an empty list and say so in the summary. This is a risk screen, not legal advice.

Return JSON only: {"claims":[{"quote":"","type":"","risk":"","why":"","support":"","fix":""}],"overall":"","summary":""}

WEBSITE TEXT:
${String(text || '').slice(0, 24000)}`;
}
const normQuote = (t) => String(t || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^a-z0-9%'" ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Only claims whose quote really is in the website text are kept.
export function normalizeGreenClaims(raw, sourceText = '') {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const hay = normQuote(sourceText);
  const claims = (Array.isArray(r.claims) ? r.claims : []).map(c => ({
    quote: tidy(c?.quote, 240), type: CLAIM_TYPES.includes(c?.type) ? c.type : 'other', risk: RISK_LEVELS.includes(c?.risk) ? c.risk : 'medium',
    why: tidy(c?.why, 260), support: tidy(c?.support, 200), fix: tidy(c?.fix, 260),
  })).filter(c => c.quote.length >= 8 && (!hay || hay.includes(normQuote(c.quote)))).slice(0, 15);
  const counts = { high: claims.filter(c => c.risk === 'high').length, medium: claims.filter(c => c.risk === 'medium').length, low: claims.filter(c => c.risk === 'low').length };
  const overall = claims.length ? (counts.high ? 'high' : counts.medium ? 'medium' : 'low') : 'none';
  return { claims, counts, overall, summary: tidy(r.summary, 500) };
}
export const RISK_WORDS = { high: 'High risk', medium: 'Medium risk', low: 'Low risk', none: 'No claims found' };
export function greenClaimsText(g, { ranAt = null } = {}) {
  if (!g) return '';
  const lines = [`[Green claims risk (Claude's screen of the website text against the FTC Green Guides, the EU rules from 27 September 2026 and the UK Green Claims Code${ranAt ? `, run ${String(ranAt).slice(0, 10)}` : ''}). A risk screen, not legal advice.]`, ''];
  lines.push(g.claims.length ? `${plural(g.claims.length, 'claim')} found: ${g.counts.high} high, ${g.counts.medium} medium, ${g.counts.low} low risk.` : 'No environmental claims found on the pages read.');
  g.claims.forEach(c => lines.push(`- ${c.risk.toUpperCase()} (${c.type}): "${c.quote}". ${c.why} Support: ${c.support}. Fix: ${c.fix}`));
  if (g.summary) lines.push('', `READ: ${g.summary}`);
  return lines.join('\n');
}
export function greenClaimsPromptBlock(g) {
  if (!g) return '';
  if (!g.claims.length) return 'GREEN CLAIMS RISK: no environmental claims found on the pages read. For a brand whose purpose is environmental, saying little is itself a gap for VISIONARY and COGENT; otherwise neutral.';
  return `GREEN CLAIMS RISK (screen of the website's own claims, not legal advice): ${g.counts.high} high, ${g.counts.medium} medium, ${g.counts.low} low risk. ${g.claims.slice(0, 6).map(c => `${c.risk}: "${clip(c.quote, 100)}" (${c.why})`).join(' ')}
Use it for REFLECTIVE (are the claims honest and qualified?), INTENTIONAL (is there a real plan behind targets?) and COGENT (specific and supported, or vague?), and as a reputation risk. Specific, supported claims are a strength. Count it once.`;
}

// What the client report may show for all three.
export function clientMarketSignals({ trends = null, paid = null, greenClaims = null, accuracy = null } = {}) {
  const out = {};
  // v5.6.0: the AI accuracy check rides along with these.
  const acc = clientAiAccuracy(accuracy);
  if (acc) out.aiAccuracy = acc;
  if (trends?.brands?.length) out.shareOfSearch = { brands: trends.brands.map(b => ({ term: b.term, share: b.share, direction: b.direction, change: b.change, spark: b.spark })), geo: trends.geo, from: trends.from, to: trends.to, measurable: trends.measurable,
    // v5.6.0: queries only, no internal numbers beyond growth labels.
    related: trends.related ? Object.fromEntries(['brand', 'category'].filter(k => trends.related[k]).map(k => [k, { term: trends.related[k].term, rising: trends.related[k].rising.slice(0, 6), top: trends.related[k].top.slice(0, 6).map(x => ({ query: x.query })) }])) : null };
  if (paid?.google || paid?.social) out.paid = {
    google: paid.google ? { total: paid.google.total, active: paid.google.active, formats: paid.google.formats, first: paid.google.first, last: paid.google.last, messages: (paid.google.messages || []).slice(0, 3) } : null,
    social: paid.social ? { platforms: paid.social.platforms.map(p => ({ platform: p.platform, status: p.status, adsSeen: p.adsSeen, messages: p.messages.slice(0, 2) })), purposeInPaid: paid.social.purposeInPaid, messageFit: paid.social.messageFit, fitNote: paid.social.fitNote } : null,
  };
  if (greenClaims) out.greenClaims = { counts: greenClaims.counts, overall: greenClaims.overall, summary: greenClaims.summary, claims: greenClaims.claims.map(c => ({ quote: c.quote, type: c.type, risk: c.risk, why: c.why, fix: c.fix })) };
  return Object.keys(out).length ? out : null;
}
