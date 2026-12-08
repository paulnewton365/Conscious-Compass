// Client runners for share of search, paid media and green claims (v5.4.0).
import { readJsonLoose } from './outsideIn.js';
import { geoFor, trendsTerms, shapeTrends, shapeRelated, categoryTermPrompt, cleanCategoryTerm, shapeGoogleAds, adWords, greenClaimsPrompt, normalizeGreenClaims } from './marketSignals.js';

const post = async (body, fetchImpl = fetch) => {
  try {
    const r = await fetchImpl('/api/outside-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? d : { error: d.notConfigured ? 'SerpApi is not set up: SERPAPI_API_KEY needs adding in Vercel.' : (d.error || `HTTP ${r.status}`) };
  } catch (e) { return { error: e.message || 'unreachable' }; }
};

export async function runShareOfSearch({ brand, competitors = [], markets = '', category = '' }, fetchImpl = fetch) {
  const terms = trendsTerms(brand, competitors);
  if (!terms.length) return { error: 'No brand name.' };
  const geo = geoFor(markets);
  // v5.6.0: what people search with the brand and around its category, in
  // the same run. Optional: if it fails, share of search still stands.
  const relTerms = [terms[0], String(category || '').trim()].filter(Boolean);
  const [d, rel] = await Promise.all([post({ check: 'trends', terms, geo }, fetchImpl), post({ check: 'trendsRelated', terms: relTerms, geo }, fetchImpl)]);
  if (d.error) return { error: d.error };
  const t = shapeTrends(d.body, terms, { geo });
  if (!t) return { error: 'Google Trends returned no data for these names.' };
  const got = Array.isArray(rel?.results) ? rel.results : [];
  const pick = (term) => { const x = got.find(r => r.term === term && !r.error && r.related); return x ? shapeRelated(x.related, term) : null; };
  const related = { brand: pick(relTerms[0]), category: relTerms[1] ? pick(relTerms[1]) : null };
  return { ...t, ...(related.brand || related.category ? { related } : {}), checkedAt: new Date().toISOString() };
}
// The category phrase for related searches, from Claude, when none is given.
export async function categoryTerm({ brand, url }, callClaude) {
  try { return cleanCategoryTerm(await callClaude(categoryTermPrompt(brand, url))); } catch { return ''; }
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

// The teaser's versions (method 2.14, related searches 2.16). Share of search uses the competitors in
// the teaser's context, or three Claude names; green claims reads the site.
const competitorsPrompt = (brand, url) => `Name the 3 companies ${brand} (${url}) most directly competes with, then the 2 to 4 word phrase a buyer would type into Google to find companies like it. Answer with one JSON object only, for example {"competitors":["A","B","C"],"category":"industrial heat pumps"}.`;
export async function teaserShareOfSearch({ brandName, websiteUrl, context = '' }, { callClaude, peersFromContext, fetchImpl = fetch } = {}) {
  try {
    let peers = peersFromContext ? peersFromContext(context).slice(0, 4) : [];
    let category = '';
    // v5.6.0: one Claude call gives the competitors (when the context has
    // none) and the category phrase for related searches.
    if (callClaude) {
      const raw = String(await callClaude(competitorsPrompt(brandName, websiteUrl)) || '');
      const j = readJsonLoose(raw);
      if (!peers.length) peers = (Array.isArray(j?.competitors) ? j.competitors : Array.isArray(j) ? j : []).map(x => String(x).slice(0, 60)).filter(Boolean).slice(0, 3);
      category = cleanCategoryTerm(j?.category);
    }
    const t = await runShareOfSearch({ brand: brandName, competitors: peers, category }, fetchImpl);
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
