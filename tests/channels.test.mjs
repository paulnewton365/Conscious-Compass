// Channels beyond the main four (v4.28.0): Bluesky, podcasts, newsletter,
// Hacker News, reviews, TikTok, Facebook, Threads and leaders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as c from '../src/lib/channels.js';
import * as api from '../api/channels.js';
import * as media from '../api/media-audit.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-06T00:00:00Z');
const daysBack = (d) => new Date(NOW - d * 86400000).toISOString();

test('brand matching is whole-word', () => {
  assert.ok(c.mentionsBrand('We visited Quaise Energy today', 'Quaise Energy'));
  assert.ok(c.mentionsBrand('quaise-energy raised', 'Quaise Energy'));
  assert.ok(!c.mentionsBrand('Quaiser is different', 'Quaise'));
  assert.equal(c.activity(NOW - 10 * 86400000, NOW), 'active');
  assert.equal(c.activity(NOW - 60 * 86400000, NOW), 'quiet');
  assert.equal(c.activity(NOW - 300 * 86400000, NOW), 'dormant');
});

test('Bluesky: the account on the brand domain wins; own posts and mentions are counted apart', () => {
  const actors = [{ did: 'd1', handle: 'quaise.bsky.social', displayName: 'Quaise' }, { did: 'd2', handle: 'quaise.energy', displayName: 'Quaise Energy' }];
  assert.equal(c.pickBlueskyActor(actors, { brand: 'Quaise Energy', url: 'https://www.quaise.energy' }).did, 'd2');
  assert.equal(c.pickBlueskyActor([{ did: 'x', handle: 'other.bsky.social', displayName: 'Other' }], { brand: 'Quaise Energy', url: 'https://quaise.energy' }), null);
  const post = (did, handle, days, text, likes = 1) => ({ uri: `at://${did}/app.bsky.feed.post/${handle}${days}`, author: { did, handle }, record: { text, createdAt: daysBack(days) }, likeCount: likes });
  const feed = [{ post: post('d2', 'quaise.energy', 3, 'Drilling update', 9) }, { post: post('d2', 'quaise.energy', 40, 'Hiring') }, { post: post('z', 'z.bsky', 1, 'repost'), reason: { $type: 'repost' } }, { post: post('d2', 'quaise.energy', 200, 'Old') }];
  const mentions = [post('a', 'alice.bsky.social', 5, 'Quaise Energy is fascinating', 4), post('a', 'alice.bsky.social', 5, 'Quaise Energy is fascinating', 4), post('d2', 'quaise.energy', 2, 'Quaise Energy news'), post('b', 'bob.bsky.social', 120, 'Quaise Energy old')];
  const b = c.shapeBluesky({ actor: { ...actors[1], followersCount: 1200, matchedBy: 'domain' }, feed, mentions, searched: true, brand: 'Quaise Energy', now: NOW });
  assert.equal(b.account.followers, 1200);
  assert.equal(b.own.postsInWindow, 2, 'reposts and posts older than 90 days left out');
  assert.equal(b.own.lastDays, 3);
  assert.match(b.own.top[0].url, /^https:\/\/bsky\.app\/profile\/quaise\.energy\/post\//);
  assert.equal(b.mentions.count, 1, 'own posts, duplicates and old posts left out');
  assert.equal(b.mentions.authors, 1);
});

test('podcasts: a show on the brand domain is owned; appearances elsewhere are dated and matched', () => {
  const owned = c.pickOwnedShows([{ id: 1, title: 'Superhot Rock', link: 'https://quaise.energy/podcast', episodeCount: 20 }, { id: 2, title: 'Energy Talk', link: 'https://other.com', author: 'Someone' }], { brand: 'Quaise Energy', url: 'https://quaise.energy' });
  assert.deepEqual(owned.map(o => o.id), [1]);
  const cad = c.showCadence([{ datePublished: (NOW - 10 * 86400000) / 1000, title: 'Ep 20' }, { datePublished: (NOW - 50 * 86400000) / 1000, title: 'Ep 19' }], NOW);
  assert.equal(cad.lastDays, 10); assert.equal(cad.inYear, 2);
  const apps = c.shapeAppearances([
    { id: 9, feedId: 2, feedTitle: 'Energy Talk', title: 'Carlos Araque of Quaise Energy on drilling', datePublished: (NOW - 30 * 86400000) / 1000 },
    { id: 9, feedId: 2, feedTitle: 'Energy Talk', title: 'Carlos Araque of Quaise Energy on drilling', datePublished: (NOW - 30 * 86400000) / 1000 },
    { id: 8, feedId: 1, feedTitle: 'Own', title: 'Quaise Energy own', datePublished: (NOW - 30 * 86400000) / 1000 },
    { id: 7, feedId: 3, feedTitle: 'Old', title: 'Quaise Energy', datePublished: (NOW - 900 * 86400000) / 1000 },
  ], { ownIds: [1], terms: ['Quaise Energy'], now: NOW });
  assert.equal(apps.length, 1);
  assert.equal(apps[0].show, 'Energy Talk');
});

test('feeds: discovered from the page, RSS and Atom parsed, newsletters told from blogs', () => {
  const html = '<link rel="alternate" type="application/rss+xml" href="/feed"><link rel="alternate" type="application/rss+xml" href="/comments/feed">';
  assert.deepEqual(c.discoverFeeds(html, 'https://acme.com'), ['https://acme.com/feed']);
  const rss = `<rss><channel><title>Acme Notes</title><item><title><![CDATA[Issue 12 &amp; more]]></title><link>https://acme.com/12</link><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Hello&lt;/p&gt;</description></item></channel></rss>`;
  const f = c.parseFeed(rss);
  assert.equal(f.title, 'Acme Notes');
  assert.equal(f.items[0].title, 'Issue 12 & more');
  assert.equal(f.items[0].date, '2026-11-30');
  const atom = '<feed><title>A</title><entry><title>Post</title><link href="https://a.com/p"/><updated>2026-10-01T00:00:00Z</updated></entry></feed>';
  assert.equal(c.parseFeed(atom).items[0].link, 'https://a.com/p');
  assert.equal(c.parseFeed('<html></html>'), null);
  assert.equal(c.feedKind('https://acme.substack.com/feed', ''), 'newsletter');
  assert.equal(c.feedKind('https://acme.com/feed', 'Acme blog'), 'blog');
  assert.equal(c.feedStats(f.items, NOW).inYear, 1);
});

test('Hacker News: only hits that name the brand or link its domain count', () => {
  const hn = c.shapeHackerNews([
    { objectID: '1', _tags: ['story'], title: 'Quaise Energy drills with microwaves', points: 300, num_comments: 120, created_at: daysBack(100) },
    { objectID: '2', _tags: ['comment'], comment_text: 'I doubt <i>Quaise Energy</i> can scale', story_title: 'Geothermal', created_at: daysBack(90) },
    { objectID: '3', _tags: ['story'], title: 'Unrelated', url: 'https://quaise.energy/news', points: 5, created_at: daysBack(10) },
    { objectID: '4', _tags: ['comment'], comment_text: 'Something else', created_at: daysBack(10) },
  ], { brand: 'Quaise Energy', url: 'https://quaise.energy' });
  assert.equal(hn.stories, 2); assert.equal(hn.comments, 1); assert.equal(hn.points, 305);
  assert.equal(hn.sample[0].text, 'I doubt Quaise Energy can scale');
  assert.match(hn.top[0].url, /news\.ycombinator\.com\/item\?id=1/);
});

test('reviews: places and apps need the brand name; ratings are read', () => {
  assert.equal(c.shapeMapsPlace({ place_results: { title: 'Acme Clinic', rating: 4.6, reviews: 812, data_id: 'x' } }, { brand: 'Acme Clinic' }).count, 812);
  assert.equal(c.shapeMapsPlace({ local_results: [{ title: 'Other', rating: 5 }] }, { brand: 'Acme Clinic' }), null);
  assert.equal(c.shapeAppStore({ organic_results: [{ title: 'Acme', developer: { name: 'Acme Inc' }, rating: [{ rating: 4.2, count: 900 }] }] }, { brand: 'Acme' }).rating, 4.2);
  assert.equal(c.shapePlay({ organic_results: [{ items: [{ title: 'Acme', author: 'Acme', rating: 3.9 }] }] }, { brand: 'Acme' }).rating, 3.9);
});

test('channels audit: accounts without a page are not confirmed; review ratings need a link and a 0 to 5 figure', () => {
  const a = c.normalizeChannelsAudit({
    leaders: [{ name: 'Carlos Araque', role: 'CEO', platforms: [{ platform: 'LinkedIn', url: 'https://linkedin.com/in/x', followers: '12K', cadence: 'weekly', lastPost: '2026-11-30', themes: ['drilling'] }, { platform: 'X', url: 'https://x.com/c', followers: '', cadence: '', lastPost: '', themes: [] }], appearances: [{ title: 'Talk', kind: 'talk', date: '2026', url: 'https://t.com' }, { title: 'No link', kind: 'talk', date: '', url: '' }], purposeTalk: 'often', read: 'Carries the mission.' }],
    platforms: [{ platform: 'TikTok', status: 'active', url: '', followers: '', cadence: '', lastPost: '', themes: [], engagement: '', note: '' }, { platform: 'Facebook', status: 'dormant', url: 'https://facebook.com/q', followers: '2.1K', cadence: '', lastPost: '2024-01-01', themes: [], engagement: '', note: '' }],
    newsletter: { exists: false, name: '', url: '', platform: '', cadence: '', subscribers: '', themes: [], note: '' },
    reviewSites: [{ site: 'G2', url: 'https://g2.com/x', rating: '4.5', count: '120', praise: ['support'], complaints: [], note: '' }, { site: 'Capterra', url: '', rating: '4', count: '', praise: [], complaints: [], note: '' }, { site: 'Bad', url: 'https://b.com', rating: '9', count: '', praise: [], complaints: [], note: '' }],
    summary: 'Leaders carry it.',
  });
  assert.equal(a.leaders[0].platforms.length, 1, 'X is read by Grok, not Perplexity');
  assert.equal(a.leaders[0].appearances.length, 1);
  assert.equal(a.platforms.find(p => p.platform === 'TikTok').status, 'unknown');
  assert.deepEqual(a.reviewSites.map(r => r.site), ['G2']);
  assert.equal(c.normalizeChannelsAudit('nonsense'), null);
});

test('leaders: Perplexity and Grok reads join on surname; rows, text, block and the client payload', () => {
  const audit = c.normalizeChannelsAudit({ leaders: [{ name: 'Carlos Araque', role: 'CEO', platforms: [], appearances: [], purposeTalk: 'sometimes', read: '' }], platforms: [{ platform: 'Threads', status: 'absent', url: '', followers: '', cadence: '', lastPost: '', themes: [], engagement: '', note: '' }], newsletter: { exists: true, name: 'Hot Rocks', url: 'https://q.substack.com', platform: 'Substack', cadence: 'monthly', subscribers: '3K', themes: [], note: '' }, reviewSites: [], summary: 'S' });
  const lx = c.normalizeLeadersX({ leaders: [{ name: 'C. Araque', role: 'CEO', handle: 'caraque', postsLast90: '24', themes: ['geothermal'], purposeTalk: 'often', engagement: 'modest', examples: [], note: '' }, { name: 'No Handle', role: '', handle: '', postsLast90: '', themes: [], purposeTalk: 'never', engagement: '', examples: [], note: '' }], summary: '' });
  assert.equal(lx.leaders.length, 1, 'a leader without a handle is left out');
  const merged = c.mergeLeaders(audit, lx);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].x.handle, '@caraque');
  assert.equal(merged[0].purposeTalk, 'often', 'the stronger of the two reads');
  const scan = { bluesky: { account: null, own: null, mentions: { count: 0, authors: 0, top: [] }, searched: true }, podcasts: { owned: [], appearances: [] }, newsletter: { feed: null }, hackerNews: { stories: 1, comments: 0, points: 40, top: [{ title: 'Q', points: 40, comments: 2, date: '2026-01-01', url: 'u' }], sample: [] }, reviews: { sites: [{ site: 'Google reviews', rating: 4.1, count: 30, url: 'https://g' }], googleSample: [] } };
  const rows = c.channelRows({ scan, audit });
  assert.deepEqual(rows.map(r => r.id), ['bluesky', 'threads', 'podcast', 'newsletter', 'bluesky-talk', 'podcast-talk', 'hackernews']);
  assert.equal(rows.find(r => r.id === 'bluesky').status, 'absent');
  assert.equal(rows.find(r => r.id === 'newsletter').source, 'Perplexity');
  assert.equal(rows.find(r => r.id === 'hackernews').status, 'discussed');
  const text = c.channelsText({ scan, audit, leadersX: lx });
  assert.ok(text.startsWith(c.AUTO_PREFIX));
  assert.match(text, /LEADERS' OWN VOICES/);
  assert.match(text, /X @caraque: about 24 posts/);
  assert.ok(!/[—–]/.test(text));
  const block = c.channelsPromptBlock({ scan, audit, leadersX: lx });
  assert.match(block, /VISIONARY and INTENTIONAL/);
  assert.match(block, /Google reviews 4\.1\/5 \(30\)/);
  const client = c.clientChannels({ scan, audit, leadersX: lx });
  assert.equal(client.leaders[0].platforms.at(-1).platform, 'X');
  assert.ok(!JSON.stringify(client).includes('@caraque'), 'handles stay out of the client report');
  assert.equal(c.clientChannels({}), null);
});

test('server: Podcast Index signs requests; the scan reads every part and reports what is not set up', async () => {
  const h = api.podcastHeaders({ key: 'K', secret: 'S', now: 1700000000000 });
  assert.equal(h['X-Auth-Date'], '1700000000');
  assert.match(h.Authorization, /^[0-9a-f]{40}$/);
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push(String(url));
    const json = (o, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(o) });
    const u = String(url);
    if (u.includes('createSession')) return json({ accessJwt: 'jwt', handle: 'antenna.bsky.social' });
    if (u.includes('getProfile') && u.includes('quaise.energy')) return json({ did: 'd2', handle: 'quaise.energy', followersCount: 50 });
    if (u.includes('getAuthorFeed')) return json({ feed: [{ post: { uri: 'at://d2/app.bsky.feed.post/1', author: { did: 'd2' }, record: { text: 'Hi', createdAt: daysBack(2) } } }] });
    if (u.includes('searchPosts')) { assert.equal(opts.headers.Authorization, 'Bearer jwt'); return json({ posts: [{ uri: 'at://a/app.bsky.feed.post/9', author: { did: 'a', handle: 'a.bsky' }, record: { text: 'Quaise Energy rocks', createdAt: daysBack(3) } }] }); }
    if (u.includes('podcastindex') && u.includes('byterm')) { assert.ok(opts.headers['X-Auth-Key']); return json({ feeds: [] }); }
    if (u.includes('podcastindex') && u.includes('byperson')) return json({ items: [] });
    if (u.includes('hn.algolia')) return json({ hits: [{ objectID: '1', _tags: ['story'], title: 'Quaise Energy', points: 10, created_at: daysBack(20) }] });
    if (u.endsWith('/feed')) return { ok: true, status: 200, text: async () => '<rss><channel><title>Q</title><item><title>One</title><pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate></item></channel></rss>' };
    return { ok: false, status: 404, text: async () => '' };
  };
  const env = { BLUESKY_HANDLE: 'antenna.bsky.social', BLUESKY_APP_PASSWORD: 'p', PODCASTINDEX_API_KEY: 'K', PODCASTINDEX_API_SECRET: 'S' };
  const out = await api.scan({ brand: 'Quaise Energy', url: 'https://quaise.energy', parts: { bluesky: true, podcasts: true, newsletter: true, hackerNews: true, reviews: { google: true } } }, { fetchImpl, env, now: NOW });
  assert.equal(out.bluesky.account.handle, 'quaise.energy');
  assert.equal(out.bluesky.mentions.count, 1);
  assert.deepEqual(out.podcasts.owned, []);
  assert.equal(out.hackerNews.stories, 1);
  assert.equal(out.newsletter.items[0].title, 'One');
  assert.ok(out.notes.some(n => /Reviews \(SerpApi\) is not set up/.test(n)));
  assert.ok(!calls.some(u => u.includes('serpapi')), 'no SerpApi key, no SerpApi call');
  const missing = await api.scan({ brand: 'Q', url: 'https://q.com', parts: { podcasts: true } }, { fetchImpl, env: {}, now: NOW });
  assert.ok(missing.notes.some(n => /Podcast Index is not set up/.test(n)));
});

test('server: connection checks and the Grok leaders read', async () => {
  const ok = (o) => ({ ok: true, status: 200, text: async () => JSON.stringify(o) });
  assert.deepEqual(await api.checkService('bluesky', { env: {} }), { notConfigured: true });
  const b = await api.checkService('bluesky', { env: { BLUESKY_HANDLE: 'a', BLUESKY_APP_PASSWORD: 'b' }, fetchImpl: async (u) => (String(u).includes('createSession') ? ok({ accessJwt: 'j', handle: 'a.bsky.social' }) : ok({ posts: [{}] })) });
  assert.equal(b.ok, true); assert.equal(b.handle, 'a.bsky.social');
  const bad = await api.checkService('bluesky', { env: { BLUESKY_HANDLE: 'a', BLUESKY_APP_PASSWORD: 'b' }, fetchImpl: async () => ({ ok: false, status: 401, text: async () => '{}' }) });
  assert.match(bad.error, /rejected the handle or app password/);
  const p = await api.checkService('podcasts', { env: { PODCASTINDEX_API_KEY: 'k', PODCASTINDEX_API_SECRET: 's' }, fetchImpl: async () => ok({ count: 1, feeds: [{}] }) });
  assert.equal(p.ok, true);
  let sent = null;
  const lx = await api.leadersX({ brand: 'Quaise', url: 'https://q.com', leaders: ['Carlos Araque, CEO'] }, { env: { XAI_API_KEY: 'x' }, now: new Date(NOW), fetchImpl: async (u, o) => { sent = JSON.parse(o.body); return ok({ output_text: JSON.stringify({ leaders: [{ name: 'Carlos Araque', role: 'CEO', handle: 'carlos', postsLast90: '12', themes: [], purposeTalk: 'often', engagement: '', examples: [], note: '' }], summary: '' }) }); } });
  assert.equal(lx.leaders[0].handle, '@carlos');
  assert.equal(sent.tools[0].type, 'x_search');
  assert.equal(sent.text.format.name, 'leaders_x');
});

test('the Perplexity channels audit is a media-audit kind with its own schema', () => {
  const r = media.buildRequest({ kind: 'channels', brand: 'Acme', url: 'https://acme.com', businessModel: 'b2b', leaders: ['Jane Doe, CEO'] });
  assert.equal(r.background, true);
  assert.equal(r.response_format.json_schema.name, 'channels_audit');
  assert.match(r.input, /Jane Doe, CEO/);
  assert.match(r.input, /G2 and Capterra/);
  assert.ok(!/[—–]/.test(r.input));
});

test('the app wires the channels into the social step, scoring, the report and admin checks', () => {
  assert.match(app, /data-field="channels-run"/);
  assert.match(app, /channelsPromptBlock\(/);
  assert.match(app, /BeyondChannelsSection|ChannelsSection/);
  assert.match(app, /api\/channels\?check=connection&service=bluesky/);
  assert.match(app, /api\/channels\?check=connection&service=podcasts/);
});
