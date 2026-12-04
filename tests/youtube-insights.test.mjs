// YouTube insights (v4.25.0): the right channel, recent performance,
// comments and whether the brand replies, videos by others with view counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as y from '../src/lib/youtubeInsights.js';
import * as api from '../api/youtube.js';
import * as q from '../src/lib/assessmentQuality.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const NOW = new Date('2026-12-01T00:00:00Z').getTime();
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();

test('channel URLs and handles resolve to what the API needs', () => {
  assert.deepEqual(y.channelRef('https://www.youtube.com/@QuaiseEnergy'), { handle: '@QuaiseEnergy' });
  assert.deepEqual(y.channelRef('@quaise'), { handle: '@quaise' });
  assert.deepEqual(y.channelRef('youtube.com/channel/UCabcdefghijklmnopqrstuv'), { id: 'UCabcdefghijklmnopqrstuv' });
  assert.deepEqual(y.channelRef('https://youtube.com/user/quaise'), { username: 'quaise' });
  assert.deepEqual(y.channelRef('https://youtube.com/c/Quaise'), { custom: 'Quaise' });
  assert.equal(y.channelRef('https://vimeo.com/quaise'), null);
  assert.equal(y.durationSeconds('PT1H2M3S'), 3723);
  assert.equal(y.durationSeconds('PT45S'), 45);
});

const uploads = [
  { id: 'a', title: 'Drilling to 20 km', publishedAt: daysAgo(10), seconds: 600, views: 9000, likes: 400, comments: 50, url: 'u/a' },
  { id: 'b', title: 'Short clip', publishedAt: daysAgo(30), seconds: 45, views: 3000, likes: 60, comments: 0, url: 'u/b' },
  { id: 'c', title: 'Panel recording', publishedAt: daysAgo(60), seconds: 3600, views: 1000, likes: 10, comments: 1, url: 'u/c' },
  { id: 'd', title: 'Old explainer', publishedAt: daysAgo(120), seconds: 300, views: 2000, likes: 50, comments: 5, url: 'u/d' },
  { id: 'e', title: 'Older update', publishedAt: daysAgo(150), seconds: 240, views: 1000, likes: 20, comments: 2, url: 'u/e' },
];

test('the figures: cadence, typical views, engagement, short-form share, trend, replies, videos by others', () => {
  const m = y.computeYouTubeMetrics({
    channel: { subscribers: 10000 },
    uploads,
    commentThreads: [{ brandReplied: true }, { brandReplied: false }, { brandReplied: false }, { brandReplied: false }],
    thirdParty: [{ title: 'Review', channelTitle: 'Energy Explained', views: 400000, url: 'v/1' }, { title: 'Reupload', channelTitle: 'Bot', views: 200, url: 'v/2' }],
  }, NOW);
  assert.equal(m.uploads90, 3);
  assert.equal(m.postsPerMonth, 1);
  assert.equal(m.lastUploadDays, 10);
  assert.equal(m.medianViews, 2000);
  assert.equal(m.viewsToSubscribers, 0.2);
  assert.equal(m.shortFormShare, 20);
  assert.equal(m.trendPct, 100, 'median 3000 recently against 1500 before');
  assert.equal(m.brandReplyPct, 25);
  assert.equal(m.top[0].title, 'Drilling to 20 km');
  assert.equal(m.thirdPartyTop[0].views, 400000, 'the biggest video by others first');
  assert.equal(m.thirdPartyViews, 400200);
});

test('the read, the editable text and the scoring block', () => {
  const read = y.normalizeYouTubeRead('```json\n{"themes":[{"theme":"Drilling milestones","share":60},{"theme":"Event recordings","share":40}],"purposeCarried":"Mostly milestones — little on why it matters.","commentTone":"positive","commentNote":"Engineers and investors.","recurring":["When is the first plant?"],"verdict":"Tell the why."}\n```');
  assert.equal(read.themes.length, 2);
  assert.ok(!/[—–]/.test(read.purposeCarried));
  const channel = { title: 'Quaise Energy', url: 'https://www.youtube.com/@quaise', subscribers: 10000, videos: 80, views: 900000 };
  const metrics = y.computeYouTubeMetrics({ channel, uploads, commentThreads: [{ brandReplied: false }], thirdParty: [] }, NOW);
  const t = y.youtubeText({ channel, metrics, read, resolvedBy: 'from the handle' });
  assert.ok(t.startsWith('[API Data]'), 'shown as verified data');
  assert.ok(q.isAutoText(t), 'the quality record reads it as automated');
  assert.match(t, /- Cadence: 3 uploads in the last 90 days \(about 1 a month\); last upload 10 days ago\./);
  assert.match(t, /WHAT THE CHANNEL IS ABOUT\n- Drilling milestones \(about 60%\)/);
  assert.match(t, /The brand replied in 0% of them\./);
  assert.match(t, /VIDEOS BY OTHERS\n- None found\./);
  const block = y.youtubePromptBlock({ channel, metrics, read });
  assert.match(block, /for VISIONARY and SENTIENT; cadence, reach and engagement for AWAKE; the audience's voice and whether the brand replies for AWARE and ATTENTIVE/);
  assert.match(block, /Count it once with the social analysis/);
  assert.equal(y.youtubePromptBlock(null), '');
  assert.match(y.youtubeText({ channel: null, metrics: y.computeYouTubeMetrics({}, NOW) }), /No official channel was found/);
  assert.ok(y.youtubeFigures({ channel, metrics }).some(([, l]) => l === 'uploads a month'));
});

test('the endpoint: handle first, uploads, comments with brand replies, videos by others', async () => {
  const calls = [];
  const CH = 'UCabcdefghijklmnopqrstuv';
  const fetchImpl = async (url) => {
    const u = new URL(url);
    const path = u.pathname.split('/').pop();
    calls.push(`${path}${u.searchParams.get('forHandle') ? ':handle' : ''}${u.searchParams.get('type') ? `:${u.searchParams.get('type')}` : ''}`);
    const ok = (b) => ({ ok: true, status: 200, json: async () => b });
    if (path === 'channels') return ok({ items: [{ id: CH, snippet: { title: 'Quaise', customUrl: '@quaise' }, statistics: { subscriberCount: '10000', videoCount: '80', viewCount: '900000' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] });
    if (path === 'playlistItems') return ok({ items: [{ contentDetails: { videoId: 'a' } }, { contentDetails: { videoId: 'b' } }] });
    if (path === 'videos') {
      const ids = u.searchParams.get('id').split(',');
      return ok({ items: ids.map((id, i) => ({ id, snippet: { title: `V ${id}`, publishedAt: daysAgo(5 + i), channelId: id.startsWith('x') ? 'UCother' : CH, channelTitle: id.startsWith('x') ? 'Other' : 'Quaise' }, statistics: { viewCount: String(1000 * (i + 1)), likeCount: '10', commentCount: '2' }, contentDetails: { duration: 'PT5M' } })) });
    }
    if (path === 'commentThreads') return ok({ items: [
      { snippet: { topLevelComment: { snippet: { textDisplay: 'Great work', authorChannelId: { value: 'UCfan' } } } }, replies: { comments: [{ snippet: { authorChannelId: { value: CH } } }] } },
      { snippet: { topLevelComment: { snippet: { textDisplay: 'When?', authorChannelId: { value: 'UCfan2' } } } } },
      { snippet: { topLevelComment: { snippet: { textDisplay: 'Thanks all', authorChannelId: { value: CH } } } } },
    ] });
    if (path === 'search') return ok({ items: [{ id: { videoId: 'x1' }, snippet: { channelId: 'UCother' } }, { id: { videoId: 'a' }, snippet: { channelId: CH } }] });
    return { ok: false, status: 404, json: async () => ({ error: { message: 'nope' } }) };
  };
  const out = await api.deepYouTube({ query: 'Quaise', channel: 'https://www.youtube.com/@quaise' }, { apiKey: 'k', fetchImpl });
  assert.equal(calls[0], 'channels:handle', 'the handle is used, not a name search');
  assert.ok(!calls.includes('search:channel'));
  assert.equal(out.resolvedBy, 'from the handle');
  assert.equal(out.channel.url, 'https://www.youtube.com/@quaise');
  assert.equal(out.uploads.length, 2);
  assert.equal(out.commentThreads.length, 4, 'two videos, two outside threads each; the brand\'s own comment is skipped');
  assert.equal(out.commentThreads.filter(t => t.brandReplied).length, 2);
  assert.deepEqual(out.thirdParty.map(v => v.id), ['x1'], 'the brand\'s own videos are not counted as others\'');
  // No URL: a name search finds the channel.
  calls.length = 0;
  const byName = await api.deepYouTube({ query: 'Quaise' }, { apiKey: 'k', fetchImpl: async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/search') && u.searchParams.get('type') === 'channel') return { ok: true, status: 200, json: async () => ({ items: [{ snippet: { channelId: CH, channelTitle: 'Quaise' } }] }) };
    return fetchImpl(url);
  } });
  assert.equal(byName.resolvedBy, 'by searching the brand name');
});

test('the social step: URL field, a button, figures, the health check runs it, scoring reads it', () => {
  assert.ok(app.includes("{urlField('so-yt-url', 'youtubeUrl', 'https://www.youtube.com/@...')}"));
  assert.ok(app.includes('data-field="yt-run"') && app.includes('data-field="yt-figures"'));
  assert.ok(app.includes("await runYouTube(parsed?.youtube?.url || '');"));
  assert.ok(app.includes('${scoringInputs.social?.youtubeInsights ? `\\n${youtubePromptBlock(scoringInputs.social.youtubeInsights)}\\n` : \'\'}'));
  assert.equal(JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).functions['api/youtube.js'].maxDuration, 60);
});
