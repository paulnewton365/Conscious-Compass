// Channels beyond the main four (v4.28.0).
//
// The social step reads LinkedIn, X, Instagram and YouTube in depth. This
// module covers the rest, each with its own source:
//
// - Bluesky: the brand's account and what others post about it, through
//   Bluesky's own API (public reads; search signs in with an app password).
// - Podcasts: a show the brand runs, and episodes that mention the brand or
//   its leaders, through Podcast Index.
// - Newsletter or blog: the brand's feed, read from its site (RSS or Atom).
// - Hacker News: whether engineers and investors discuss the brand, through
//   the Algolia Hacker News search.
// - Reviews: Google reviews and the app stores through SerpApi; G2, Capterra
//   and other category sites through the Perplexity channels audit.
// - TikTok, Facebook and Threads: no API reads other people's accounts, so
//   the Perplexity channels audit reads them, marked as lighter confidence.
// - Leaders' own voices: the Perplexity channels audit (LinkedIn, talks,
//   podcasts, bylines) and a Grok read of their X posts.
//
// This module holds the pure parts: shaping each source, the footprint rows
// the report draws, the text the social analysis reads, the block final
// scoring reads, and what the client report may show.

import { readJsonLoose, hostOf } from './outsideIn.js';

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const tidy = (s, n) => clip(String(s ?? '').replace(/[—–]/g, '-'), n);
const link = (u) => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim().slice(0, 400) : '');
const DAY = 86400000;
const toMs = (v) => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
};
const isoDay = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : null);
const daysAgo = (ms, now) => (ms ? Math.max(0, Math.round((now - ms) / DAY)) : null);
const norm = (s) => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const num = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const m = String(v ?? '').replace(/,/g, '').match(/(\d+(?:\.\d+)?)\s*([kKmM])?/);
  if (!m) return null;
  return Math.round(Number(m[1]) * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : 1) * 100) / 100;
};
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const AUTO_PREFIX = '[Channels beyond the main four:';

// A brand name as a whole-word pattern, tolerant of spacing and punctuation.
export function brandPattern(brand) {
  const words = norm(brand).split(' ').filter(Boolean);
  if (!words.length) return null;
  return new RegExp(`(^|[^a-z0-9])${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^a-z0-9]{0,2}')}($|[^a-z0-9])`, 'i');
}
export const mentionsBrand = (text, brand) => { const p = brandPattern(brand); return !!(p && p.test(String(text || '').toLowerCase())); };
const domainOf = (url) => hostOf(url).replace(/^www\./, '');

// Activity from the date of the last post: active within a month, quiet
// within four, dormant after that.
export function activity(lastMs, now = Date.now()) {
  if (!lastMs) return 'unknown';
  const d = (now - lastMs) / DAY;
  return d <= 31 ? 'active' : d <= 120 ? 'quiet' : 'dormant';
}
export const STATUS_WORDS = { active: 'Active', quiet: 'Quiet', dormant: 'Dormant', absent: 'Not found', unknown: 'Not confirmed', discussed: 'Discussed', unheard: 'Not discussed' };

// ── Bluesky ──
export const BLUESKY_WINDOW_DAYS = 90;
const bskyPostUrl = (uri, handle) => {
  const id = String(uri || '').split('/').pop();
  return id && handle ? `https://bsky.app/profile/${handle}/post/${id}` : '';
};
// The brand's account: a handle on the brand's own domain wins (Bluesky
// verifies those), then an exact display-name match.
export function pickBlueskyActor(actors = [], { brand = '', url = '' } = {}) {
  const domain = domainOf(url);
  const list = Array.isArray(actors) ? actors : [];
  const onDomain = domain && list.find(a => { const h = String(a?.handle || '').toLowerCase(); return h === domain || h.endsWith(`.${domain}`); });
  if (onDomain) return { ...onDomain, matchedBy: 'domain' };
  const name = norm(brand);
  const exact = name && list.find(a => norm(a?.displayName) === name || norm(String(a?.handle || '').split('.')[0]) === name.replace(/ /g, ''));
  return exact ? { ...exact, matchedBy: 'name' } : null;
}
const engagementOf = (p) => (p?.likeCount || 0) + (p?.repostCount || 0) + (p?.replyCount || 0) + (p?.quoteCount || 0);
export function blueskyOwnStats(feed = [], { did = '', handle = '', now = Date.now() } = {}) {
  const posts = (Array.isArray(feed) ? feed : [])
    .filter(f => !f?.reason && (!did || f?.post?.author?.did === did))
    .map(f => f.post)
    .filter(Boolean);
  const dated = posts.map(p => ({ p, t: toMs(p?.record?.createdAt || p?.indexedAt) })).filter(x => x.t);
  const last = dated.reduce((m, x) => Math.max(m, x.t), 0) || null;
  const recent = dated.filter(x => now - x.t <= BLUESKY_WINDOW_DAYS * DAY);
  const eng = recent.map(x => engagementOf(x.p));
  return {
    postsInWindow: recent.length,
    perWeek: Math.round((recent.length / (BLUESKY_WINDOW_DAYS / 7)) * 10) / 10,
    last: isoDay(last),
    lastDays: daysAgo(last, now),
    avgEngagement: eng.length ? Math.round((eng.reduce((a, b) => a + b, 0) / eng.length) * 10) / 10 : 0,
    top: recent.sort((a, b) => engagementOf(b.p) - engagementOf(a.p)).slice(0, 3)
      .map(x => ({ text: tidy(x.p?.record?.text, 240), date: isoDay(x.t), engagement: engagementOf(x.p), url: bskyPostUrl(x.p?.uri, handle) })),
  };
}
export function blueskyMentionStats(posts = [], { did = '', brand = '', now = Date.now() } = {}) {
  const seen = new Set();
  const list = (Array.isArray(posts) ? posts : []).filter(p => {
    if (!p?.uri || seen.has(p.uri)) return false;
    seen.add(p.uri);
    if (did && p?.author?.did === did) return false;
    const t = toMs(p?.record?.createdAt || p?.indexedAt);
    if (!t || now - t > BLUESKY_WINDOW_DAYS * DAY) return false;
    return !brand || mentionsBrand(p?.record?.text, brand) || JSON.stringify(p?.record?.facets || p?.embed || '').toLowerCase().includes(norm(brand).replace(/ /g, ''));
  });
  const authors = new Set(list.map(p => p?.author?.did).filter(Boolean));
  return {
    count: list.length,
    authors: authors.size,
    engagement: list.reduce((a, p) => a + engagementOf(p), 0),
    top: list.sort((a, b) => engagementOf(b) - engagementOf(a)).slice(0, 5).map(p => ({
      text: tidy(p?.record?.text, 240), author: p?.author?.handle || '', date: isoDay(toMs(p?.record?.createdAt)), engagement: engagementOf(p), url: bskyPostUrl(p?.uri, p?.author?.handle),
    })),
  };
}
export function shapeBluesky({ actor = null, profile = null, feed = [], mentions = [], searched = false, brand = '', now = Date.now() } = {}) {
  const p = profile || actor;
  const account = p?.did ? {
    handle: p.handle, displayName: tidy(p.displayName, 120), followers: p.followersCount ?? null, posts: p.postsCount ?? null,
    url: `https://bsky.app/profile/${p.handle}`, matchedBy: actor?.matchedBy || null,
  } : null;
  return {
    account,
    own: account ? blueskyOwnStats(feed, { did: p.did, handle: p.handle, now }) : null,
    mentions: searched ? blueskyMentionStats(mentions, { did: p?.did || '', brand, now }) : null,
    searched,
  };
}

// ── Podcasts (Podcast Index) ──
export function pickOwnedShows(feeds = [], { brand = '', url = '' } = {}) {
  const domain = domainOf(url);
  const name = norm(brand);
  return (Array.isArray(feeds) ? feeds : []).filter(f => {
    const host = domainOf(f?.link || '');
    if (domain && host && (host === domain || host.endsWith(`.${domain}`))) return true;
    const by = norm(`${f?.ownerName || ''} ${f?.author || ''}`);
    return !!name && by.includes(name);
  }).slice(0, 3).map(f => ({
    id: f.id, title: tidy(f.title, 160), url: link(f.link) || link(f.url), author: tidy(f.author || f.ownerName, 120),
    episodes: f.episodeCount ?? null, last: isoDay(toMs(f.newestItemPublishTime || f.lastUpdateTime)), description: tidy(f.description, 300),
  }));
}
export function showCadence(items = [], now = Date.now()) {
  const times = (Array.isArray(items) ? items : []).map(i => toMs(i?.datePublished)).filter(Boolean).sort((a, b) => b - a);
  const year = times.filter(t => now - t <= 365 * DAY).length;
  return { last: isoDay(times[0] || null), lastDays: daysAgo(times[0] || null, now), inYear: year, perMonth: Math.round((year / 12) * 10) / 10, recent: (Array.isArray(items) ? items : []).slice(0, 5).map(i => ({ title: tidy(i?.title, 160), date: isoDay(toMs(i?.datePublished)) })) };
}
// Episodes elsewhere that name the brand or a leader: earned audio.
export function shapeAppearances(items = [], { ownIds = [], terms = [], now = Date.now() } = {}) {
  const seen = new Set();
  return (Array.isArray(items) ? items : [])
    .filter(i => i && !ownIds.includes(i.feedId))
    .filter(i => { const k = i.id || i.guid || `${i.feedTitle}|${i.title}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .filter(i => { const t = toMs(i.datePublished); return t && now - t <= 2 * 365 * DAY; })
    .filter(i => !terms.length || terms.some(term => mentionsBrand(`${i.title} ${i.description || ''}`, term)))
    .sort((a, b) => toMs(b.datePublished) - toMs(a.datePublished))
    .slice(0, 12)
    .map(i => ({ title: tidy(i.title, 160), show: tidy(i.feedTitle, 120), date: isoDay(toMs(i.datePublished)), url: link(i.link) || link(i.enclosureUrl) }));
}

// ── Newsletter or blog (RSS and Atom) ──
export function discoverFeeds(html = '', base = '') {
  const out = [];
  const re = /<link\b[^>]*>/gi;
  let m;
  while ((m = re.exec(String(html)))) {
    const tag = m[0];
    if (!/rel=["']?alternate/i.test(tag) || !/type=["']?application\/(rss|atom)\+xml/i.test(tag)) continue;
    const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1];
    if (!href) continue;
    try { out.push(new URL(href, base).href); } catch { /* skip */ }
  }
  return [...new Set(out)].filter(u => !/comments\/feed/i.test(u)).slice(0, 4);
}
const tagText = (block, name) => {
  const m = String(block).match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ');
};
export function parseFeed(xml = '') {
  const s = String(xml);
  if (!/<(rss|feed|rdf:RDF)\b/i.test(s)) return null;
  const atom = /<feed\b/i.test(s) && !/<rss\b/i.test(s);
  const blocks = s.match(atom ? /<entry\b[\s\S]*?<\/entry>/gi : /<item\b[\s\S]*?<\/item>/gi) || [];
  const head = s.split(atom ? /<entry\b/i : /<item\b/i)[0];
  const items = blocks.map(b => {
    const href = atom ? ((b.match(/<link\b[^>]*href=["']([^"']+)["']/i) || [])[1] || '') : tagText(b, 'link');
    return {
      title: tidy(tagText(b, 'title'), 200),
      date: isoDay(toMs(tagText(b, atom ? 'updated' : 'pubDate') || tagText(b, 'published') || tagText(b, 'dc:date'))),
      link: link(clip(href, 400)),
      summary: tidy(tagText(b, atom ? 'summary' : 'description') || tagText(b, 'content'), 280),
    };
  }).filter(i => i.title);
  return { title: tidy(tagText(head, 'title'), 160), items };
}
export function feedKind(feedUrl = '', title = '') {
  if (/substack\.com|beehiiv\.com|buttondown\.|ghost\.io|mailchi\.mp|convertkit|kit\.com|newsletter/i.test(`${feedUrl} ${title}`)) return 'newsletter';
  return 'blog';
}
export function feedStats(items = [], now = Date.now()) {
  const times = items.map(i => toMs(i.date)).filter(Boolean).sort((a, b) => b - a);
  const year = times.filter(t => now - t <= 365 * DAY).length;
  return { count: items.length, last: isoDay(times[0] || null), lastDays: daysAgo(times[0] || null, now), inYear: year, perMonth: Math.round((year / 12) * 10) / 10 };
}

// ── Hacker News (Algolia) ──
export const HN_WINDOW_YEARS = 2;
export function shapeHackerNews(hits = [], { brand = '', url = '' } = {}) {
  const domain = domainOf(url);
  const relevant = (Array.isArray(hits) ? hits : []).filter(h => {
    const text = `${h?.title || h?.story_title || ''} ${h?.comment_text || h?.story_text || ''}`;
    return mentionsBrand(text.replace(/<[^>]+>/g, ' '), brand) || (domain && String(h?.url || '').includes(domain));
  });
  const seen = new Set();
  const uniq = relevant.filter(h => (seen.has(h.objectID) ? false : (seen.add(h.objectID), true)));
  const stories = uniq.filter(h => (h._tags || []).includes('story'));
  const comments = uniq.filter(h => (h._tags || []).includes('comment'));
  const hn = (id) => `https://news.ycombinator.com/item?id=${id}`;
  return {
    stories: stories.length,
    comments: comments.length,
    points: stories.reduce((a, s) => a + (s.points || 0), 0),
    top: stories.sort((a, b) => (b.points || 0) - (a.points || 0)).slice(0, 5).map(s => ({ title: tidy(s.title, 200), points: s.points || 0, comments: s.num_comments || 0, date: isoDay(toMs(s.created_at)), url: hn(s.objectID) })),
    sample: comments.slice(0, 6).map(c => ({ text: tidy(String(c.comment_text || '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'), 260), story: tidy(c.story_title, 140), date: isoDay(toMs(c.created_at)), url: hn(c.objectID) })),
  };
}

// ── Reviews (SerpApi) ──
export function shapeMapsPlace(body = {}, { brand = '' } = {}) {
  const place = body?.place_results || (Array.isArray(body?.local_results) ? body.local_results.find(l => mentionsBrand(l?.title, brand)) : null);
  if (!place || !mentionsBrand(place.title, brand)) return null;
  const rating = num(place.rating);
  return rating == null ? null : { site: 'Google reviews', rating, count: num(place.reviews) ?? null, title: tidy(place.title, 120), address: tidy(place.address, 160), dataId: place.data_id || null, url: link(place.link) || (place.place_id ? `https://www.google.com/maps/place/?q=place_id:${place.place_id}` : '') };
}
export function shapeMapsReviews(body = {}) {
  return (Array.isArray(body?.reviews) ? body.reviews : []).slice(0, 8).map(r => ({ rating: num(r.rating), text: tidy(r.snippet || r.extracted_snippet?.original, 260), date: tidy(r.date, 40) })).filter(r => r.text);
}
export function shapeAppStore(body = {}, { brand = '' } = {}) {
  const hit = (Array.isArray(body?.organic_results) ? body.organic_results : []).find(a => mentionsBrand(a?.developer?.name || a?.developer || '', brand) || mentionsBrand(a?.title, brand));
  if (!hit) return null;
  const r = Array.isArray(hit.rating) ? hit.rating[0] : hit.rating;
  const rating = num(r?.rating ?? r);
  return rating == null ? null : { site: 'App Store', rating, count: num(r?.count ?? hit.reviews) ?? null, title: tidy(hit.title, 120), url: link(hit.link) };
}
export function shapePlay(body = {}, { brand = '' } = {}) {
  const items = (Array.isArray(body?.organic_results) ? body.organic_results : []).flatMap(s => (Array.isArray(s?.items) ? s.items : [s]));
  const hit = items.find(a => mentionsBrand(a?.author || a?.developer || '', brand) || mentionsBrand(a?.title, brand));
  if (!hit) return null;
  const rating = num(hit.rating);
  return rating == null ? null : { site: 'Google Play', rating, count: num(hit.reviews) ?? null, title: tidy(hit.title, 120), url: link(hit.link) };
}

// ── The Perplexity channels audit ──
const s = { type: 'string' };
const ob = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = (items) => ({ type: 'array', items });
export const PURPOSE_TALK = ['often', 'sometimes', 'rarely', 'never', 'unknown'];
const PLATFORM_STATUS = ['active', 'quiet', 'dormant', 'absent', 'unknown'];
export const CHANNELS_SCHEMA = ob({
  leaders: arr(ob({
    name: s, role: s,
    platforms: arr(ob({ platform: s, url: s, followers: s, cadence: s, lastPost: s, themes: arr(s) })),
    appearances: arr(ob({ title: s, kind: { type: 'string', enum: ['podcast', 'talk', 'byline', 'interview'] }, date: s, url: s })),
    purposeTalk: { type: 'string', enum: PURPOSE_TALK },
    read: s,
  })),
  platforms: arr(ob({ platform: { type: 'string', enum: ['TikTok', 'Facebook', 'Threads'] }, status: { type: 'string', enum: PLATFORM_STATUS }, url: s, followers: s, cadence: s, lastPost: s, themes: arr(s), engagement: s, note: s })),
  newsletter: ob({ exists: { type: 'boolean' }, name: s, url: s, platform: s, cadence: s, subscribers: s, themes: arr(s), note: s }),
  reviewSites: arr(ob({ site: s, url: s, rating: s, count: s, praise: arr(s), complaints: arr(s), note: s })),
  summary: s,
});
export function channelsPrompt({ brand, url, businessModel = '', context = '', leaders = [] }) {
  const named = leaders.filter(Boolean);
  return `Audit how ${brand} (${url}) shows up beyond LinkedIn company pages, X, Instagram and YouTube. Search the web and open the real pages before you judge.

1. LEADERS. ${named.length ? `Read these leaders: ${named.join('; ')}.` : `Identify the chief executive and up to two other leaders who speak for ${brand} in public (founders, chief sustainability or technology officers).`} For each: their own LinkedIn profile and activity (follower count, how often they post, the date of their last post, what they post about), any other channel they use for the brand, and podcast guest spots, conference talks, bylines and interviews in the last two years (title, date, link). Judge how often they talk about the brand's purpose or mission, not just its products: often, sometimes, rarely, never, or unknown when you could not see their posts. Write a one-sentence read. Do not include X: it is read separately.
2. TIKTOK, FACEBOOK AND THREADS. For each, whether an official account exists, its link, followers, posting cadence, the date of the last post, themes and visible engagement. Status: active (posted within a month), quiet (within four months), dormant (older), absent (no official account) or unknown (could not confirm). These pages are hard to read from search, so say so in the note where you are unsure; never invent a figure.
3. NEWSLETTER. Whether the brand runs an email newsletter or a Substack, Beehiiv or similar publication: its name, sign-up or archive link, platform, cadence, any public subscriber figure and the themes of recent issues.
4. REVIEWS. The review sites that matter for a ${businessModel ? `${businessModel.toUpperCase()} ` : ''}brand in this category: G2 and Capterra for software, Google reviews for places and services, the App Store and Google Play for apps, Trustpilot and sector sites where they fit. For each site where ${brand} has a profile: link, rating out of 5, review count, two or three recurring points of praise and of complaint. Leave out sites where it has no profile.
5. SUMMARY: two or three sentences on what these channels add to, or take away from, the picture the main channels give.

${context ? `Agency context: ${clip(context, 1200)}\n\n` : ''}Give figures as written on the page (for example "12.4K"), and leave a field empty rather than guess. Write in US English and do not use em dashes.`;
}
const PLATFORM_ORDER = ['TikTok', 'Facebook', 'Threads'];
export function normalizeChannelsAudit(raw) {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const strs = (a, n = 6, len = 80) => (Array.isArray(a) ? a.map(x => tidy(x, len)).filter(Boolean).slice(0, n) : []);
  const out = {
    leaders: (Array.isArray(r.leaders) ? r.leaders : []).map(l => ({
      name: tidy(l?.name, 80), role: tidy(l?.role, 80),
      platforms: (Array.isArray(l?.platforms) ? l.platforms : []).map(p => ({ platform: tidy(p?.platform, 40), url: link(p?.url), followers: tidy(p?.followers, 24), cadence: tidy(p?.cadence, 60), lastPost: tidy(p?.lastPost, 24), themes: strs(p?.themes, 4, 60) })).filter(p => p.platform && !/^x\b|twitter/i.test(p.platform)).slice(0, 4),
      appearances: (Array.isArray(l?.appearances) ? l.appearances : []).map(a => ({ title: tidy(a?.title, 160), kind: ['podcast', 'talk', 'byline', 'interview'].includes(a?.kind) ? a.kind : 'interview', date: tidy(a?.date, 20), url: link(a?.url) })).filter(a => a.title && a.url).slice(0, 6),
      purposeTalk: PURPOSE_TALK.includes(l?.purposeTalk) ? l.purposeTalk : 'unknown',
      read: tidy(l?.read, 300),
    })).filter(l => l.name).slice(0, 3),
    platforms: PLATFORM_ORDER.map(name => {
      const p = (Array.isArray(r.platforms) ? r.platforms : []).find(x => x?.platform === name);
      return p ? { platform: name, status: PLATFORM_STATUS.includes(p.status) ? p.status : 'unknown', url: link(p.url), followers: tidy(p.followers, 24), cadence: tidy(p.cadence, 60), lastPost: tidy(p.lastPost, 24), themes: strs(p.themes, 4, 60), engagement: tidy(p.engagement, 160), note: tidy(p.note, 240) } : null;
    }).filter(Boolean)
      // An account without a page is not confirmed.
      .map(p => (p.status !== 'absent' && p.status !== 'unknown' && !p.url ? { ...p, status: 'unknown' } : p)),
    newsletter: r.newsletter && typeof r.newsletter === 'object' ? { exists: !!r.newsletter.exists, name: tidy(r.newsletter.name, 120), url: link(r.newsletter.url), platform: tidy(r.newsletter.platform, 40), cadence: tidy(r.newsletter.cadence, 60), subscribers: tidy(r.newsletter.subscribers, 24), themes: strs(r.newsletter.themes, 4, 60), note: tidy(r.newsletter.note, 240) } : null,
    reviewSites: (Array.isArray(r.reviewSites) ? r.reviewSites : []).map(x => ({ site: tidy(x?.site, 60), url: link(x?.url), rating: num(x?.rating), count: num(x?.count), praise: strs(x?.praise, 3, 120), complaints: strs(x?.complaints, 3, 120), note: tidy(x?.note, 200) }))
      .filter(x => x.site && x.url && x.rating != null && x.rating >= 0 && x.rating <= 5).slice(0, 6),
    summary: tidy(r.summary, 600),
  };
  return out.leaders.length || out.platforms.length || out.newsletter?.exists || out.reviewSites.length || out.summary ? out : null;
}

// ── Grok: leaders on X ──
export const LEADERS_X_SCHEMA = ob({
  leaders: arr(ob({ name: s, role: s, handle: s, postsLast90: s, themes: arr(s), purposeTalk: { type: 'string', enum: PURPOSE_TALK }, engagement: s, examples: arr(ob({ text: s, url: s, date: s })), note: s })),
  summary: s,
});
export function leadersXPrompt({ brand, url = '', leaders = [], from, to }) {
  const named = leaders.filter(Boolean);
  return `Read the X accounts of the people who lead ${brand} (${url}) between ${from} and ${to}.
${named.length ? `Leaders to read: ${named.join('; ')}.` : `Find the chief executive and up to two other leaders who speak for ${brand} in public.`}
For each leader with an X account you can confirm: their handle, roughly how many posts they made in the window, the themes they post about, how often they talk about ${brand}'s purpose or mission rather than its products (often, sometimes, rarely, never), how much engagement their posts get, and up to two example posts with links. Leave out anyone whose account you cannot confirm, and say so in the summary. Never invent a handle, a figure or a post. Read at most 60 posts in all. Answer as JSON matching the schema. US English, no em dashes.`;
}
export function normalizeLeadersX(raw) {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const leaders = (Array.isArray(r.leaders) ? r.leaders : []).map(l => ({
    name: tidy(l?.name, 80), role: tidy(l?.role, 80), handle: tidy(String(l?.handle || '').replace(/^@?/, '@'), 40),
    postsLast90: num(l?.postsLast90), themes: (Array.isArray(l?.themes) ? l.themes : []).map(t => tidy(t, 60)).filter(Boolean).slice(0, 4),
    purposeTalk: PURPOSE_TALK.includes(l?.purposeTalk) ? l.purposeTalk : 'unknown', engagement: tidy(l?.engagement, 160),
    examples: (Array.isArray(l?.examples) ? l.examples : []).map(e => ({ text: tidy(e?.text, 240), url: link(e?.url), date: tidy(e?.date, 20) })).filter(e => e.text && e.url).slice(0, 2),
    note: tidy(l?.note, 200),
  })).filter(l => l.name && l.handle.length > 1).slice(0, 3);
  return leaders.length || r.summary ? { leaders, summary: tidy(r.summary, 400) } : null;
}

// ── Putting it together ──
// The leaders from both reads, joined on surname.
const surname = (n) => norm(n).split(' ').pop();
export function mergeLeaders(audit = null, leadersX = null) {
  const out = (audit?.leaders || []).map(l => ({ ...l, x: null }));
  for (const x of leadersX?.leaders || []) {
    const hit = out.find(l => surname(l.name) && surname(l.name) === surname(x.name));
    if (hit) hit.x = x;
    else out.push({ name: x.name, role: x.role, platforms: [], appearances: [], purposeTalk: x.purposeTalk, read: x.note, x });
  }
  // The strongest purpose signal of the two reads stands.
  const rank = (p) => ['never', 'rarely', 'sometimes', 'often'].indexOf(p);
  return out.slice(0, 3).map(l => ({ ...l, purposeTalk: l.x && rank(l.x.purposeTalk) > rank(l.purposeTalk) ? l.x.purposeTalk : l.purposeTalk }));
}

// One row per channel for the footprint visual: owned channels first, then
// the conversation about the brand.
export function channelRows({ scan = null, audit = null } = {}) {
  const rows = [];
  const b = scan?.bluesky;
  if (b) {
    if (b.account) rows.push({ id: 'bluesky', label: 'Bluesky', kind: 'owned', status: b.own?.lastDays != null ? activity(Date.now() - b.own.lastDays * DAY) : 'unknown', figure: b.account.followers, figureLabel: 'followers', last: b.own?.last || null, note: b.own?.postsInWindow ? `${plural(b.own.postsInWindow, 'post')} in 90 days` : 'No posts in 90 days', url: b.account.url, source: 'Bluesky API' });
    else rows.push({ id: 'bluesky', label: 'Bluesky', kind: 'owned', status: 'absent', figure: null, figureLabel: '', last: null, note: 'No account on the brand\'s domain or name', url: '', source: 'Bluesky API' });
  }
  for (const p of audit?.platforms || []) {
    rows.push({ id: p.platform.toLowerCase(), label: p.platform, kind: 'owned', status: p.status, figure: num(p.followers), figureLabel: p.followers ? 'followers' : '', last: p.lastPost || null, note: p.cadence || p.note || '', url: p.url, source: 'Perplexity, lighter confidence' });
  }
  const pod = scan?.podcasts;
  if (pod) {
    const show = pod.owned?.[0];
    rows.push(show
      ? { id: 'podcast', label: 'Podcast', kind: 'owned', status: show.cadence?.lastDays != null ? activity(Date.now() - show.cadence.lastDays * DAY) : 'unknown', figure: show.episodes, figureLabel: 'episodes', last: show.cadence?.last || show.last, note: tidy(show.title, 80), url: show.url, source: 'Podcast Index' }
      : { id: 'podcast', label: 'Podcast', kind: 'owned', status: 'absent', figure: null, figureLabel: '', last: null, note: 'No show of its own found', url: '', source: 'Podcast Index' });
  }
  const nl = scan?.newsletter;
  const nla = audit?.newsletter;
  if (nl?.feed) {
    rows.push({ id: 'newsletter', label: nl.kind === 'newsletter' ? 'Newsletter' : 'Blog', kind: 'owned', status: nl.stats?.lastDays != null ? activity(Date.now() - nl.stats.lastDays * DAY) : 'unknown', figure: nl.stats?.inYear ?? null, figureLabel: 'issues in a year', last: nl.stats?.last || null, note: nl.title || '', url: nl.feed, source: 'RSS feed' });
  } else if (nla?.exists) {
    rows.push({ id: 'newsletter', label: 'Newsletter', kind: 'owned', status: nla.url ? 'unknown' : 'unknown', figure: num(nla.subscribers), figureLabel: nla.subscribers ? 'subscribers' : '', last: null, note: nla.cadence || nla.name || '', url: nla.url, source: 'Perplexity' });
  } else if (nl || nla) {
    rows.push({ id: 'newsletter', label: 'Newsletter', kind: 'owned', status: 'absent', figure: null, figureLabel: '', last: null, note: 'No newsletter or blog feed found', url: '', source: nl ? 'RSS feed' : 'Perplexity' });
  }
  if (b?.mentions) rows.push({ id: 'bluesky-talk', label: 'Bluesky conversation', kind: 'conversation', status: b.mentions.count ? 'discussed' : 'unheard', figure: b.mentions.count, figureLabel: 'posts in 90 days', last: b.mentions.top?.[0]?.date || null, note: b.mentions.count ? `${plural(b.mentions.authors, 'author')}` : '', url: '', source: 'Bluesky API' });
  if (pod?.appearances) rows.push({ id: 'podcast-talk', label: 'Podcast mentions', kind: 'conversation', status: pod.appearances.length ? 'discussed' : 'unheard', figure: pod.appearances.length, figureLabel: 'episodes in 2 years', last: pod.appearances[0]?.date || null, note: pod.appearances[0]?.show || '', url: '', source: 'Podcast Index' });
  const hn = scan?.hackerNews;
  if (hn) rows.push({ id: 'hackernews', label: 'Hacker News', kind: 'conversation', status: hn.stories + hn.comments ? 'discussed' : 'unheard', figure: hn.stories + hn.comments, figureLabel: 'stories and comments in 2 years', last: hn.top?.[0]?.date || null, note: hn.stories ? `${plural(hn.stories, 'story', 'stories')}, ${hn.points} points` : '', url: '', source: 'Hacker News' });
  return rows;
}
export function reviewRows({ scan = null, audit = null } = {}) {
  const out = [...(scan?.reviews?.sites || [])];
  for (const r of audit?.reviewSites || []) if (!out.some(o => norm(o.site) === norm(r.site))) out.push({ site: r.site, rating: r.rating, count: r.count, url: r.url, praise: r.praise, complaints: r.complaints });
  return out.slice(0, 6);
}

const describeRow = (r) => `${r.label}: ${STATUS_WORDS[r.status] || r.status}${r.figure != null ? `, ${r.figure.toLocaleString('en-US')} ${r.figureLabel}` : ''}${r.last ? `, last ${r.last}` : ''}${r.note ? `. ${r.note}` : ''} (${r.source})`;
export function channelsText({ scan = null, audit = null, leadersX = null } = {}, { ranAt = null } = {}) {
  const rows = channelRows({ scan, audit });
  const leaders = mergeLeaders(audit, leadersX);
  const reviews = reviewRows({ scan, audit });
  if (!rows.length && !leaders.length && !reviews.length) return '';
  const lines = [`${AUTO_PREFIX} Bluesky, podcasts, newsletter, Hacker News, reviews, TikTok, Facebook, Threads and leaders${ranAt ? `, run ${String(ranAt).slice(0, 10)}` : ''}. Check it and correct anything that is wrong.]`, ''];
  if (rows.length) { lines.push('CHANNELS'); rows.forEach(r => lines.push(`- ${describeRow(r)}`)); lines.push(''); }
  const b = scan?.bluesky;
  if (b?.own?.top?.length) { lines.push('BLUESKY, THE BRAND\'S BEST POSTS'); b.own.top.forEach(p => lines.push(`- ${p.date}: "${p.text}" (${p.engagement} interactions)`)); lines.push(''); }
  if (b?.mentions?.top?.length) { lines.push('BLUESKY, WHAT OTHERS SAY'); b.mentions.top.forEach(p => lines.push(`- @${p.author}, ${p.date}: "${p.text}"`)); lines.push(''); }
  const pod = scan?.podcasts;
  if (pod?.owned?.[0]?.cadence?.recent?.length) { lines.push(`PODCAST: ${pod.owned[0].title}`); pod.owned[0].cadence.recent.forEach(e => lines.push(`- ${e.date}: ${e.title}`)); lines.push(''); }
  if (pod?.appearances?.length) { lines.push('PODCAST EPISODES THAT NAME THE BRAND OR ITS LEADERS'); pod.appearances.slice(0, 8).forEach(e => lines.push(`- ${e.date}, ${e.show}: ${e.title}`)); lines.push(''); }
  const nl = scan?.newsletter;
  if (nl?.items?.length) { lines.push(`${nl.kind === 'newsletter' ? 'NEWSLETTER' : 'BLOG'}: LATEST ISSUES`); nl.items.slice(0, 5).forEach(i => lines.push(`- ${i.date || 'undated'}: ${i.title}${i.summary ? `. ${clip(i.summary, 160)}` : ''}`)); lines.push(''); }
  else if (audit?.newsletter?.exists) { const n = audit.newsletter; lines.push(`NEWSLETTER: ${n.name || 'unnamed'}${n.platform ? ` on ${n.platform}` : ''}${n.cadence ? `, ${n.cadence}` : ''}${n.subscribers ? `, ${n.subscribers} subscribers` : ''}${n.themes.length ? `. Themes: ${n.themes.join(', ')}` : ''}${n.note ? `. ${n.note}` : ''}`); lines.push(''); }
  const hn = scan?.hackerNews;
  if (hn?.top?.length || hn?.sample?.length) {
    lines.push('HACKER NEWS');
    hn.top.forEach(s => lines.push(`- Story, ${s.date}: ${s.title} (${s.points} points, ${s.comments} comments)`));
    hn.sample.forEach(c => lines.push(`- Comment, ${c.date}${c.story ? ` on "${c.story}"` : ''}: "${c.text}"`));
    lines.push('');
  }
  for (const p of audit?.platforms || []) if (p.themes.length || p.engagement || p.note) lines.push(`${p.platform.toUpperCase()}: ${[p.themes.length ? `themes ${p.themes.join(', ')}` : '', p.engagement, p.note].filter(Boolean).join('. ')}`);
  if (audit?.platforms?.length) lines.push('');
  if (leaders.length) {
    lines.push('LEADERS\' OWN VOICES');
    for (const l of leaders) {
      lines.push(`- ${l.name}${l.role ? `, ${l.role}` : ''}. Talks about the purpose: ${l.purposeTalk}.${l.read ? ` ${l.read}` : ''}`);
      l.platforms.forEach(p => lines.push(`  ${p.platform}: ${[p.followers && `${p.followers} followers`, p.cadence, p.lastPost && `last post ${p.lastPost}`, p.themes.length && `about ${p.themes.join(', ')}`].filter(Boolean).join(', ')}`));
      if (l.x) lines.push(`  X ${l.x.handle}: ${l.x.postsLast90 != null ? `about ${l.x.postsLast90} posts in 90 days` : 'posting rate unclear'}${l.x.themes.length ? `, about ${l.x.themes.join(', ')}` : ''}${l.x.engagement ? `. ${l.x.engagement}` : ''}`);
      l.appearances.slice(0, 3).forEach(a => lines.push(`  ${a.kind}, ${a.date || 'undated'}: ${a.title}`));
    }
    lines.push('');
  }
  if (reviews.length) {
    lines.push('REVIEWS');
    reviews.forEach(r => lines.push(`- ${r.site}: ${r.rating} out of 5${r.count != null ? ` from ${r.count.toLocaleString('en-US')} reviews` : ''}${r.praise?.length ? `. Praise: ${r.praise.join('; ')}` : ''}${r.complaints?.length ? `. Complaints: ${r.complaints.join('; ')}` : ''}`));
    const g = scan?.reviews?.googleSample || [];
    g.slice(0, 4).forEach(x => lines.push(`  Google review${x.rating != null ? ` (${x.rating}/5)` : ''}: "${x.text}"`));
    lines.push('');
  }
  if (audit?.summary) lines.push(`READ: ${audit.summary}`);
  return lines.join('\n').trim();
}

// For final scoring: the channels, routed to the attributes they inform.
export function channelsPromptBlock({ scan = null, audit = null, leadersX = null } = {}, editedText = null) {
  const rows = channelRows({ scan, audit });
  const leaders = mergeLeaders(audit, leadersX);
  const reviews = reviewRows({ scan, audit });
  if (!rows.length && !leaders.length && !reviews.length) return '';
  const out = ['CHANNELS BEYOND THE MAIN FOUR (Bluesky, Podcast Index, RSS, Hacker News and SerpApi reads, a Perplexity audit and a Grok read of leaders on X, checked by the assessor):'];
  if (rows.length) out.push(rows.map(describeRow).join('; ') + '.');
  if (leaders.length) out.push(`Leaders: ${leaders.map(l => `${l.name}${l.role ? ` (${l.role})` : ''} talks about the purpose ${l.purposeTalk === 'unknown' ? '(not confirmed)' : l.purposeTalk}${l.x ? `, on X as ${l.x.handle}` : ''}${l.appearances.length ? `, ${plural(l.appearances.length, 'appearance')} found` : ''}`).join('; ')}.`);
  if (reviews.length) out.push(`Reviews: ${reviews.map(r => `${r.site} ${r.rating}/5${r.count != null ? ` (${r.count})` : ''}`).join('; ')}.`);
  if (editedText && !editedText.startsWith(AUTO_PREFIX)) out.push(`The assessor corrected the read: ${clip(editedText, 1500)}`);
  out.push('Use it for ATTENTIVE (does the brand show up and listen where its audiences are?), COGENT (one story across every channel?), VISIONARY and INTENTIONAL (do the leaders carry the purpose in their own voice?), AWARE (what customers, engineers and investors say in reviews and on Hacker News) and AWAKE (is the brand part of its category\'s conversation?). An absent channel is a gap only where the brand\'s audience is there; TikTok, Facebook and Threads come from search and are lighter evidence. Count each finding once with the social analysis.');
  return out.join('\n');
}

// What the client report may show.
export function clientChannels({ scan = null, audit = null, leadersX = null } = {}) {
  const rows = channelRows({ scan, audit }).map(r => ({ id: r.id, label: r.label, kind: r.kind, status: r.status, figure: r.figure, figureLabel: r.figureLabel, last: r.last, note: r.note, source: r.source }));
  const leaders = mergeLeaders(audit, leadersX).map(l => ({
    name: l.name, role: l.role, purposeTalk: l.purposeTalk, read: l.read,
    platforms: [...l.platforms.map(p => ({ platform: p.platform, followers: p.followers, cadence: p.cadence })), ...(l.x ? [{ platform: 'X', followers: '', cadence: l.x.postsLast90 != null ? `about ${l.x.postsLast90} posts in 90 days` : '' }] : [])],
    appearances: l.appearances.slice(0, 3).map(a => ({ title: a.title, kind: a.kind, date: a.date })),
  }));
  const reviews = reviewRows({ scan, audit }).map(r => ({ site: r.site, rating: r.rating, count: r.count }));
  return rows.length || leaders.length || reviews.length ? { rows, leaders, reviews } : null;
}

export const PURPOSE_WORDS = { often: 'Often', sometimes: 'Sometimes', rarely: 'Rarely', never: 'Never', unknown: 'Not confirmed' };
