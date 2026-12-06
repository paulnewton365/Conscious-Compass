// Channels beyond the main four (v4.28.0). One endpoint:
//
// GET  ?check=connection&service=bluesky|podcasts   admin connection checks
// POST { check: 'scan', brand, url, blueskyHandle, newsletterUrl, leaders,
//        parts: { bluesky, podcasts, newsletter, hackerNews, reviews: { google, apps } } }
//      Bluesky, Podcast Index, the brand's feed, Hacker News and review
//      sites, read in parallel. Any part can be left out (the light read skips
//      reviews, which spend SerpApi searches).
// POST { check: 'leadersX', brand, url, leaders }   Grok reads leaders on X
//
// The pure parts (shaping, rows, texts) live in src/lib/channels.js.
// Callers must be signed in (api/_auth.js). Keys stay on the server:
// BLUESKY_HANDLE, BLUESKY_APP_PASSWORD, PODCASTINDEX_API_KEY,
// PODCASTINDEX_API_SECRET, SERPAPI_API_KEY and XAI_API_KEY.

import { createHash } from 'node:crypto';
import { requireUser } from './_auth.js';
import { answerText, readAuditJson } from './grok.js';
import { originOf } from '../src/lib/outsideIn.js';
import {
  pickBlueskyActor, shapeBluesky, BLUESKY_WINDOW_DAYS, pickOwnedShows, showCadence, shapeAppearances,
  discoverFeeds, parseFeed, feedKind, feedStats, shapeHackerNews, HN_WINDOW_YEARS,
  shapeMapsPlace, shapeMapsReviews, shapeAppStore, shapePlay, leadersXPrompt, LEADERS_X_SCHEMA, normalizeLeadersX,
} from '../src/lib/channels.js';

const UA = 'ConsciousCompass/4 (+https://antennagroup.com)';
const BSKY_PUBLIC = 'https://public.api.bsky.app/xrpc';
const BSKY_SEARCH_OPEN = 'https://api.bsky.app/xrpc';
const BSKY_ENTRY = 'https://bsky.social/xrpc';
const PI = 'https://api.podcastindex.org/api/1.0';
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const DAY = 86400000;

async function get(url, { fetchImpl, headers = {}, timeoutMs = 15000, method = 'GET', body } = {}) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetchImpl(url, { method, headers: { 'User-Agent': UA, ...headers }, body, redirect: 'follow', signal: c.signal });
    const text = await r.text().catch(() => '');
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { ok: r.ok, status: r.status, text, json };
  } catch (e) {
    return { ok: false, status: 0, text: '', json: null, error: e.name === 'AbortError' ? 'timed out' : e.message };
  } finally {
    clearTimeout(t);
  }
}

// ── Bluesky ──
export async function blueskySession({ fetchImpl = fetch, env = process.env } = {}) {
  const identifier = String(env.BLUESKY_HANDLE || '').replace(/^@/, '').trim();
  const password = String(env.BLUESKY_APP_PASSWORD || '').trim();
  if (!identifier || !password) return { notConfigured: true };
  const r = await get(`${BSKY_ENTRY}/com.atproto.server.createSession`, { fetchImpl, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password }) });
  if (!r.ok || !r.json?.accessJwt) return { error: r.status === 401 ? 'Bluesky rejected the handle or app password. Check BLUESKY_HANDLE and BLUESKY_APP_PASSWORD in Vercel.' : (r.json?.message || r.error || `Bluesky said HTTP ${r.status}`) };
  return { jwt: r.json.accessJwt, handle: r.json.handle };
}
async function blueskySearch(q, { since, session, fetchImpl }) {
  const qs = new URLSearchParams({ q, since, limit: '100', sort: 'latest' });
  if (session?.jwt) {
    const r = await get(`${BSKY_ENTRY}/app.bsky.feed.searchPosts?${qs}`, { fetchImpl, headers: { Authorization: `Bearer ${session.jwt}` } });
    if (r.ok) return Array.isArray(r.json?.posts) ? r.json.posts : [];
  }
  const r = await get(`${BSKY_SEARCH_OPEN}/app.bsky.feed.searchPosts?${qs}`, { fetchImpl });
  return r.ok && Array.isArray(r.json?.posts) ? r.json.posts : null;
}
export async function bluesky({ brand, url, handle = '' }, { fetchImpl = fetch, env = process.env, now = Date.now() } = {}) {
  const domain = (originOf(url) || '').replace(/^https?:\/\/(www\.)?/, '');
  const profileOf = async (actor) => { const r = await get(`${BSKY_PUBLIC}/app.bsky.actor.getProfile?actor=${encodeURIComponent(actor)}`, { fetchImpl }); return r.ok && r.json?.did ? r.json : null; };
  let actor = null;
  const given = String(handle || '').replace(/^https?:\/\/bsky\.app\/profile\//i, '').replace(/^@/, '').split(/[/?#]/)[0].trim();
  if (given) { const p = await profileOf(given); if (p) actor = { ...p, matchedBy: 'given' }; }
  if (!actor && domain) { const p = await profileOf(domain); if (p) actor = { ...p, matchedBy: 'domain' }; }
  if (!actor && brand) {
    const r = await get(`${BSKY_PUBLIC}/app.bsky.actor.searchActors?${new URLSearchParams({ q: brand, limit: '15' })}`, { fetchImpl });
    const pick = pickBlueskyActor(r.json?.actors || [], { brand, url });
    if (pick) { const p = await profileOf(pick.did); actor = p ? { ...p, matchedBy: pick.matchedBy } : pick; }
  }
  let feed = [];
  if (actor?.did) {
    const r = await get(`${BSKY_PUBLIC}/app.bsky.feed.getAuthorFeed?${new URLSearchParams({ actor: actor.did, limit: '100', filter: 'posts_no_replies' })}`, { fetchImpl });
    feed = Array.isArray(r.json?.feed) ? r.json.feed : [];
  }
  const session = await blueskySession({ fetchImpl, env });
  const since = new Date(now - BLUESKY_WINDOW_DAYS * DAY).toISOString();
  const queries = [`"${brand}"`, ...(domain ? [`domain:${domain}`] : [])];
  const found = await Promise.all(queries.map(q => blueskySearch(q, { since, session, fetchImpl })));
  const searched = found.some(Array.isArray);
  return {
    ...shapeBluesky({ actor, profile: actor, feed, mentions: found.filter(Array.isArray).flat(), searched, brand, now }),
    ...(searched ? {} : { searchNote: session.notConfigured ? 'Bluesky search needs BLUESKY_HANDLE and BLUESKY_APP_PASSWORD in Vercel.' : session.error || 'Bluesky search did not answer.' }),
  };
}

// ── Podcast Index ──
export function podcastHeaders({ key, secret, now = Date.now() }) {
  const ts = String(Math.floor(now / 1000));
  return { 'X-Auth-Key': key, 'X-Auth-Date': ts, Authorization: createHash('sha1').update(key + secret + ts).digest('hex') };
}
export async function podcasts({ brand, url, leaders = [] }, { fetchImpl = fetch, env = process.env, now = Date.now() } = {}) {
  const key = env.PODCASTINDEX_API_KEY; const secret = env.PODCASTINDEX_API_SECRET;
  if (!key || !secret) return { notConfigured: true };
  const pi = (path) => get(`${PI}${path}`, { fetchImpl, headers: podcastHeaders({ key, secret, now }), timeoutMs: 15000 });
  const feedsR = await pi(`/search/byterm?${new URLSearchParams({ q: brand, max: '25' })}`);
  if (!feedsR.ok) return { error: feedsR.status === 401 ? 'Podcast Index rejected the key. Check PODCASTINDEX_API_KEY and PODCASTINDEX_API_SECRET in Vercel.' : (feedsR.json?.description || feedsR.error || `Podcast Index said HTTP ${feedsR.status}`) };
  const owned = pickOwnedShows(feedsR.json?.feeds || [], { brand, url });
  const withCadence = await Promise.all(owned.map(async (show) => {
    const r = await pi(`/episodes/byfeedid?${new URLSearchParams({ id: String(show.id), max: '50' })}`);
    return { ...show, cadence: showCadence(r.json?.items || [], now) };
  }));
  const names = [brand, ...leaders.map(l => String(l).split(',')[0].trim()).filter(Boolean)].slice(0, 4);
  const people = await Promise.all(names.map(n => pi(`/search/byperson?${new URLSearchParams({ q: n, max: '40' })}`)));
  const items = people.flatMap(r => (Array.isArray(r.json?.items) ? r.json.items : []));
  return { owned: withCadence, appearances: shapeAppearances(items, { ownIds: owned.map(o => o.id), terms: names, now }) };
}

// ── Newsletter or blog feed ──
export async function newsletter({ url, newsletterUrl = '' }, { fetchImpl = fetch, now = Date.now() } = {}) {
  const origin = originOf(url);
  const candidates = [];
  const explicit = String(newsletterUrl || '').trim();
  if (/^https?:\/\//i.test(explicit)) {
    candidates.push(explicit);
    if (/substack\.com|beehiiv\.com|ghost\.io/i.test(explicit)) candidates.push(`${explicit.replace(/\/+$/, '')}/feed`);
    const page = await get(explicit, { fetchImpl, timeoutMs: 12000 });
    if (page.ok) candidates.push(...discoverFeeds(page.text, explicit));
  }
  if (origin) {
    const home = await get(origin, { fetchImpl, timeoutMs: 12000 });
    if (home.ok) candidates.push(...discoverFeeds(home.text, origin));
    candidates.push(`${origin}/feed`, `${origin}/rss.xml`, `${origin}/feed.xml`, `${origin}/blog/rss.xml`, `${origin}/blog/feed`);
  }
  for (const feed of [...new Set(candidates)].slice(0, 9)) {
    const r = await get(feed, { fetchImpl, timeoutMs: 10000 });
    const parsed = r.ok ? parseFeed(r.text) : null;
    if (parsed?.items?.length) return { feed, title: parsed.title, kind: feedKind(feed, parsed.title), stats: feedStats(parsed.items, now), items: parsed.items.slice(0, 8) };
  }
  return { feed: null };
}

// ── Hacker News ──
export async function hackerNews({ brand, url }, { fetchImpl = fetch, now = Date.now() } = {}) {
  const since = Math.floor((now - HN_WINDOW_YEARS * 365 * DAY) / 1000);
  const domain = (originOf(url) || '').replace(/^https?:\/\/(www\.)?/, '');
  const q = (params) => get(`https://hn.algolia.com/api/v1/search?${new URLSearchParams({ numericFilters: `created_at_i>${since}`, hitsPerPage: '100', ...params })}`, { fetchImpl });
  const [byName, byDomain] = await Promise.all([
    q({ query: `"${brand}"`, tags: '(story,comment)' }),
    domain ? q({ query: domain, tags: 'story', restrictSearchableAttributes: 'url' }) : Promise.resolve({ json: { hits: [] } }),
  ]);
  if (!byName.ok && !byName.json) return { error: byName.error || `Hacker News search said HTTP ${byName.status}` };
  return shapeHackerNews([...(byName.json?.hits || []), ...(byDomain.json?.hits || [])], { brand, url });
}

// ── Reviews (SerpApi) ──
export async function reviews({ brand, google = true, apps = false }, { fetchImpl = fetch, env = process.env } = {}) {
  const key = env.SERPAPI_API_KEY;
  if (!key) return { notConfigured: true };
  const serp = (params) => get(`https://serpapi.com/search.json?${new URLSearchParams({ ...params, api_key: key })}`, { fetchImpl, timeoutMs: 30000 });
  const sites = []; let googleSample = [];
  const jobs = [];
  if (google) jobs.push((async () => {
    const r = await serp({ engine: 'google_maps', q: brand, type: 'search', hl: 'en', gl: 'us' });
    const place = r.ok ? shapeMapsPlace(r.json || {}, { brand }) : null;
    if (!place) return;
    sites.push({ site: place.site, rating: place.rating, count: place.count, url: place.url, title: place.title });
    if (place.dataId) { const r2 = await serp({ engine: 'google_maps_reviews', data_id: place.dataId, sort_by: 'newestFirst', hl: 'en' }); googleSample = r2.ok ? shapeMapsReviews(r2.json || {}) : []; }
  })());
  if (apps) {
    jobs.push(serp({ engine: 'apple_app_store', term: brand, country: 'us' }).then(r => { const a = r.ok ? shapeAppStore(r.json || {}, { brand }) : null; if (a) sites.push(a); }));
    jobs.push(serp({ engine: 'google_play', q: brand, store: 'apps', gl: 'us', hl: 'en' }).then(r => { const a = r.ok ? shapePlay(r.json || {}, { brand }) : null; if (a) sites.push(a); }));
  }
  await Promise.all(jobs);
  return { sites, googleSample };
}

// ── Leaders on X (Grok) ──
export async function leadersX({ brand, url, leaders = [] }, { fetchImpl = fetch, env = process.env, now = new Date() } = {}) {
  const key = env.XAI_API_KEY;
  if (!key) return { notConfigured: true, error: 'XAI_API_KEY is not set.' };
  const iso = (d) => d.toISOString().slice(0, 10);
  const from = iso(new Date(now.getTime() - 90 * DAY)); const to = iso(now);
  const prompt = leadersXPrompt({ brand: clip(brand, 120), url: clip(url, 200), leaders: leaders.map(l => clip(l, 120)).slice(0, 3), from, to });
  const call = (structured) => get('https://api.x.ai/v1/responses', {
    fetchImpl, method: 'POST', timeoutMs: 200000, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.XAI_MODEL || 'grok-4.7',
      input: [{ role: 'user', content: prompt + (structured ? '' : '\n\nAnswer with the JSON object only.') }],
      tools: [{ type: 'x_search', from_date: from, to_date: to }, { type: 'web_search' }],
      max_tool_calls: 6, max_output_tokens: 6000,
      ...(structured ? { text: { format: { type: 'json_schema', name: 'leaders_x', schema: LEADERS_X_SCHEMA, strict: true } } } : {}),
    }),
  });
  let r = await call(true);
  if (!r.ok && [400, 404, 422].includes(r.status)) r = await call(false);
  if (!r.ok) return { error: r.status === 401 || r.status === 403 ? 'xAI rejected the key.' : r.status === 429 ? 'Grok is rate limiting requests. Try again in a minute.' : r.error === 'timed out' ? 'Grok took too long reading X. Try again.' : (r.json?.error?.message || (typeof r.json?.error === 'string' ? r.json.error : '') || `xAI said HTTP ${r.status}`) };
  const out = normalizeLeadersX(readAuditJson(answerText(r.json)));
  return out || { error: 'Grok answered, but its read of the leaders could not be read.' };
}

// ── Connection checks ──
export async function checkService(service, { fetchImpl = fetch, env = process.env } = {}) {
  if (service === 'bluesky') {
    const s = await blueskySession({ fetchImpl, env });
    if (s.notConfigured) return { notConfigured: true };
    if (s.error) return { error: s.error };
    const r = await get(`${BSKY_ENTRY}/app.bsky.feed.searchPosts?${new URLSearchParams({ q: 'climate', limit: '3' })}`, { fetchImpl, headers: { Authorization: `Bearer ${s.jwt}` } });
    return r.ok ? { ok: true, handle: s.handle, searchWorked: true, found: (r.json?.posts || []).length } : { ok: true, handle: s.handle, searchWorked: false, note: `Signed in, but a test search said HTTP ${r.status}.` };
  }
  if (service === 'podcasts') {
    const key = env.PODCASTINDEX_API_KEY; const secret = env.PODCASTINDEX_API_SECRET;
    if (!key || !secret) return { notConfigured: true };
    const r = await get(`${PI}/search/byterm?q=climate&max=1`, { fetchImpl, headers: podcastHeaders({ key, secret }) });
    if (!r.ok) return { error: r.status === 401 ? 'Podcast Index rejected the key or secret. Check both in Vercel.' : (r.json?.description || r.error || `Podcast Index said HTTP ${r.status}`) };
    return { ok: true, found: r.json?.count ?? (r.json?.feeds || []).length };
  }
  return { error: 'Unknown service.' };
}

export async function scan(b, { fetchImpl = fetch, env = process.env, now = Date.now() } = {}) {
  const brand = clip(b.brand, 120); const url = clip(b.url, 200);
  const parts = b.parts && typeof b.parts === 'object' ? b.parts : { bluesky: true, podcasts: true, newsletter: true, hackerNews: true, reviews: { google: true, apps: false } };
  const leaders = (Array.isArray(b.leaders) ? b.leaders : []).map(l => clip(l, 120)).filter(Boolean).slice(0, 3);
  const safe = (p) => p.catch(e => ({ error: e.message || 'failed' }));
  const [bsky, pods, feed, hn, rev] = await Promise.all([
    parts.bluesky ? safe(bluesky({ brand, url, handle: clip(b.blueskyHandle, 120) }, { fetchImpl, env, now })) : null,
    parts.podcasts ? safe(podcasts({ brand, url, leaders }, { fetchImpl, env, now })) : null,
    parts.newsletter ? safe(newsletter({ url, newsletterUrl: clip(b.newsletterUrl, 300) }, { fetchImpl, now })) : null,
    parts.hackerNews ? safe(hackerNews({ brand, url }, { fetchImpl, now })) : null,
    parts.reviews && (parts.reviews.google || parts.reviews.apps) ? safe(reviews({ brand, google: !!parts.reviews.google, apps: !!parts.reviews.apps }, { fetchImpl, env })) : null,
  ]);
  const out = { ranAt: new Date(now).toISOString() };
  const notes = [];
  const keep = (k, v, label) => {
    if (!v) return;
    if (v.notConfigured) { notes.push(`${label} is not set up in Vercel.`); return; }
    if (v.error) { notes.push(`${label}: ${v.error}`); return; }
    out[k] = v;
  };
  keep('bluesky', bsky, 'Bluesky'); keep('podcasts', pods, 'Podcast Index'); keep('newsletter', feed, 'Newsletter'); keep('hackerNews', hn, 'Hacker News'); keep('reviews', rev, 'Reviews (SerpApi)');
  if (bsky?.searchNote) notes.push(bsky.searchNote);
  out.notes = notes;
  return out;
}

export default async function handler(req, res, { fetchImpl = fetch } = {}) {
  if (!(await requireUser(req, res, { fetchImpl }))) return;
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  let b = {};
  if (req.method === 'POST') { try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'The request was not valid JSON.' }); } }
  const check = req.query?.check || b.check;
  try {
    if (check === 'connection') {
      const out = await checkService(req.query?.service || b.service, { fetchImpl });
      return res.status(out.notConfigured ? 503 : out.error ? 502 : 200).json(out);
    }
    if (!String(b.brand || '').trim()) return res.status(400).json({ error: 'A brand name is required.' });
    if (check === 'scan') return res.status(200).json(await scan(b, { fetchImpl }));
    if (check === 'leadersX') {
      const out = await leadersX({ brand: b.brand, url: b.url, leaders: Array.isArray(b.leaders) ? b.leaders : [] }, { fetchImpl });
      return res.status(out.error ? (out.notConfigured ? 503 : 502) : 200).json(out);
    }
    return res.status(400).json({ error: 'Unknown check.' });
  } catch (e) {
    console.error('channels error:', check, e);
    return res.status(500).json({ error: e.message || 'The check failed.' });
  }
}
