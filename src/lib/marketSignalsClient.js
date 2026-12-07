// Client runners for share of search, paid media and green claims (v5.4.0).
import { geoFor, trendsTerms, shapeTrends, shapeGoogleAds, adWords, greenClaimsPrompt, normalizeGreenClaims } from './marketSignals.js';

const post = async (body, fetchImpl = fetch) => {
  try {
    const r = await fetchImpl('/api/outside-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? d : { error: d.notConfigured ? 'SerpApi is not set up: SERPAPI_API_KEY needs adding in Vercel.' : (d.error || `HTTP ${r.status}`) };
  } catch (e) { return { error: e.message || 'unreachable' }; }
};

export async function runShareOfSearch({ brand, competitors = [], markets = '' }, fetchImpl = fetch) {
  const terms = trendsTerms(brand, competitors);
  if (!terms.length) return { error: 'No brand name.' };
  const geo = geoFor(markets);
  const d = await post({ check: 'trends', terms, geo }, fetchImpl);
  if (d.error) return { error: d.error };
  const t = shapeTrends(d.body, terms, { geo });
  return t ? { ...t, checkedAt: new Date().toISOString() } : { error: 'Google Trends returned no data for these names.' };
}

export async function runGoogleAds({ url }, fetchImpl = fetch) {
  const domain = String(url || '').replace(/^https?:\/\/(www\.)?/i, '').split('/')[0];
  if (!domain) return { error: 'No website.' };
  const d = await post({ check: 'ads', domain }, fetchImpl);
  if (d.error) return { error: d.error };
  const g = shapeGoogleAds(d.body, { domain });
  const messages = (Array.isArray(d.details) ? d.details : []).map(adWords).filter(Boolean);
  return { ...g, messages, domain, checkedAt: new Date().toISOString() };
}

export async function runGreenClaims({ brand, url, businessModel = '', markets = '', text }, { callClaude }) {
  if (!String(text || '').trim()) return { error: 'There is no website text yet. Read the site first.' };
  try {
    const raw = await callClaude(greenClaimsPrompt({ brand, url, businessModel, markets, text }));
    const g = normalizeGreenClaims(raw, text);
    return g ? { ...g, checkedAt: new Date().toISOString() } : { error: 'The screen ran, but its answer could not be read. Try again.' };
  } catch (e) { return { error: e.message || 'The screen failed.' }; }
}

// The teaser's versions (method 2.14). Share of search uses the competitors in
// the teaser's context, or three Claude names; green claims reads the site.
const competitorsPrompt = (brand, url) => `Name the 3 companies ${brand} (${url}) most directly competes with. Answer with one JSON array of names only, for example ["A","B","C"].`;
export async function teaserShareOfSearch({ brandName, websiteUrl, context = '' }, { callClaude, peersFromContext, fetchImpl = fetch } = {}) {
  try {
    let peers = peersFromContext ? peersFromContext(context).slice(0, 4) : [];
    if (!peers.length && callClaude) {
      const raw = String(await callClaude(competitorsPrompt(brandName, websiteUrl)) || '');
      try { peers = JSON.parse(raw.slice(raw.indexOf('['), raw.lastIndexOf(']') + 1)).map(x => String(x).slice(0, 60)).slice(0, 3); } catch { peers = []; }
    }
    const t = await runShareOfSearch({ brand: brandName, competitors: peers }, fetchImpl);
    return t.error ? { status: 'failed', error: t.error } : { status: 'ok', ...t };
  } catch (e) { return { status: 'failed', error: e.message }; }
}
export async function teaserGreenClaims({ brandName, websiteUrl, businessModel = '' }, { callClaude, gatherWebsite, fetchImpl = fetch } = {}) {
  try {
    const w = await gatherWebsite({ websiteUrl }, fetchImpl);
    const text = (w.pages || []).map(p => `[${p.url}]\n${p.readable || p.text}`).join('\n\n');
    const g = await runGreenClaims({ brand: brandName, url: websiteUrl, businessModel, text }, { callClaude });
    return g.error ? { status: 'failed', error: g.error } : { status: 'ok', ...g };
  } catch (e) { return { status: 'failed', error: e.message }; }
}
