// YouTube insights (v4.25.0).
//
// The social step's YouTube check used to find the channel by name and
// report lifetime totals. It now reads, through the YouTube Data API
// (api/youtube.js, mode=deep):
//
// - the right channel, from the URL or handle the assessor gives;
// - the last 50 uploads with their views, likes and comments, from which
//   this module works out cadence, typical views, engagement, short-form
//   share, the trend over 90 days and the best and worst videos;
// - the comments on the most watched videos, and whether the brand replies;
// - videos other people made about the brand, with their view counts.
//
// A Claude read of the titles, descriptions and comments adds what the
// channel is about and the audience's voice. Everything ends up in one
// editable text (youtubeAuto, marked [API Data]) that the social analysis
// reads, and in youtubeInsights, which final scoring reads, routed to the
// attributes it is evidence for and counted once.

export const YT_WINDOW_DAYS = 90;
// "Short-form" here means three minutes or less: YouTube allows Shorts up
// to three minutes, and the public API does not say which videos are Shorts.
export const SHORT_FORM_SECONDS = 180;

const DAY = 86400000;
const tidy = (v, n) => String(v ?? '').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

// ISO 8601 duration (PT1H2M3S) to seconds.
export function durationSeconds(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(iso || ''));
  if (!m) return 0;
  return (num(m[1]) * 86400) + (num(m[2]) * 3600) + (num(m[3]) * 60) + num(m[4]);
}

export function median(values) {
  const v = values.filter(x => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// Where a URL or handle points: a handle, a channel id, a legacy username,
// or a custom /c/ name (which only search can resolve).
export function channelRef(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (/^@[\w.-]{2,}$/.test(raw)) return { handle: raw };
  if (/^UC[\w-]{22}$/.test(raw)) return { id: raw };
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (!parts.length) return null;
  if (parts[0].startsWith('@')) return { handle: decodeURIComponent(parts[0]) };
  if (parts[0] === 'channel' && /^UC[\w-]{22}$/.test(parts[1] || '')) return { id: parts[1] };
  if (parts[0] === 'user' && parts[1]) return { username: parts[1] };
  if (parts[0] === 'c' && parts[1]) return { custom: decodeURIComponent(parts[1]) };
  return null;
}

// One video, as the API gives it, in the shape the metrics use.
export function shapeVideo(v) {
  const s = v?.snippet || {};
  const st = v?.statistics || {};
  return {
    id: v?.id,
    title: tidy(s.title, 200),
    description: tidy(s.description, 300),
    publishedAt: s.publishedAt || null,
    channelId: s.channelId || null,
    channelTitle: tidy(s.channelTitle, 100),
    seconds: durationSeconds(v?.contentDetails?.duration),
    views: num(st.viewCount),
    likes: num(st.likeCount),
    comments: num(st.commentCount),
    url: v?.id ? `https://www.youtube.com/watch?v=${v.id}` : '',
  };
}

const ageDays = (iso, now) => (iso ? (now - new Date(iso).getTime()) / DAY : Infinity);
const pct = (x) => (x == null ? null : Math.round(x * 1000) / 10);

// The figures, worked out from the uploads, the comments and the videos by
// others. Everything is a measurement; nothing here is judged.
export function computeYouTubeMetrics({ channel = null, uploads = [], commentThreads = [], thirdParty = [] } = {}, now = Date.now()) {
  const subs = channel?.hiddenSubscribers ? null : num(channel?.subscribers) || null;
  const vids = uploads.filter(v => v && v.publishedAt);
  const recent = vids.filter(v => ageDays(v.publishedAt, now) <= YT_WINDOW_DAYS);
  const prior = vids.filter(v => { const d = ageDays(v.publishedAt, now); return d > YT_WINDOW_DAYS && d <= YT_WINDOW_DAYS * 2; });
  const settled = vids.filter(v => ageDays(v.publishedAt, now) >= 7);
  const engagement = (v) => (v.views > 0 ? (v.likes + v.comments) / v.views : null);
  const medViews = median(vids.map(v => v.views));
  const recentMed = recent.length >= 2 ? median(recent.map(v => v.views)) : null;
  const priorMed = prior.length >= 2 ? median(prior.map(v => v.views)) : null;
  const lastUpload = vids.reduce((best, v) => (!best || v.publishedAt > best ? v.publishedAt : best), null);
  const byViews = [...settled].sort((a, b) => b.views - a.views);
  const brandReplied = commentThreads.filter(t => t.brandReplied).length;
  const tp = [...thirdParty].sort((a, b) => b.views - a.views);
  return {
    videosRead: vids.length,
    uploads90: recent.length,
    postsPerMonth: Math.round((recent.length / 3) * 10) / 10,
    lastUploadDays: lastUpload ? Math.max(0, Math.round(ageDays(lastUpload, now))) : null,
    medianViews: medViews == null ? null : Math.round(medViews),
    viewsToSubscribers: subs && medViews != null ? Math.round((medViews / subs) * 1000) / 1000 : null,
    medianEngagementPct: pct(median(vids.map(engagement).filter(x => x != null))),
    shortFormShare: vids.length ? Math.round((vids.filter(v => v.seconds > 0 && v.seconds <= SHORT_FORM_SECONDS).length / vids.length) * 100) : null,
    trendPct: recentMed != null && priorMed ? Math.round(((recentMed - priorMed) / priorMed) * 100) : null,
    top: byViews.slice(0, 3).map(v => ({ title: v.title, views: v.views, url: v.url, publishedAt: v.publishedAt })),
    bottom: byViews.length > 6 ? byViews.slice(-3).reverse().map(v => ({ title: v.title, views: v.views, url: v.url, publishedAt: v.publishedAt })) : [],
    commentThreadsRead: commentThreads.length,
    brandReplyPct: commentThreads.length ? Math.round((brandReplied / commentThreads.length) * 100) : null,
    thirdPartyVideos: tp.length,
    thirdPartyViews: tp.reduce((s, v) => s + v.views, 0),
    thirdPartyTop: tp.slice(0, 6).map(v => ({ title: v.title, channelTitle: v.channelTitle, views: v.views, url: v.url, publishedAt: v.publishedAt })),
  };
}

// ── The Claude read: what the channel is about, and the audience's voice ──

export function youtubeReadPrompt({ brand, channel, uploads = [], commentThreads = [], purpose = '' }) {
  const titles = uploads.slice(0, 50).map(v => `- ${v.title}${v.description ? ` :: ${tidy(v.description, 140)}` : ''}`).join('\n');
  const comments = commentThreads.slice(0, 60).map(t => `- ${tidy(t.text, 220)}${t.brandReplied ? ' [the brand replied]' : ''}`).join('\n');
  return `You are reading the YouTube channel of ${tidy(brand, 120)}${channel?.title ? ` ("${tidy(channel.title, 100)}")` : ''} for a brand strategist.
${purpose ? `\nWhat the brand says it stands for (from the assessment so far): ${tidy(purpose, 600)}\n` : ''}
RECENT VIDEOS (title :: start of description)
${titles || 'None'}

COMMENTS ON THE MOST WATCHED VIDEOS
${comments || 'None read (comments may be off).'}

Answer with one JSON object only:
{
  "themes": [{ "theme": "what a group of videos is about", "share": 0 }],
  "purposeCarried": "one or two sentences: does the channel tell the brand's story and purpose, or is it mostly product clips, event recordings or ads?",
  "commentTone": "positive | neutral | negative | mixed | none",
  "commentNote": "one sentence on the tone and who is commenting",
  "recurring": ["recurring questions, praise or criticism in the comments, up to four"],
  "verdict": "two sentences a strategist would act on"
}
"share" is the rough percentage of the videos in that theme; give three to six themes. Base everything on the titles and comments above; do not invent. Write in US English and do not use em dashes.`;
}

const TONES = ['positive', 'neutral', 'negative', 'mixed', 'none'];
export function normalizeYouTubeRead(raw) {
  let r = raw;
  if (typeof r === 'string') {
    const t = r.replace(/```(?:json)?/gi, '');
    const a = t.indexOf('{'); const b = t.lastIndexOf('}');
    try { r = JSON.parse(a >= 0 && b > a ? t.slice(a, b + 1) : t); } catch { return null; }
  }
  if (!r || typeof r !== 'object') return null;
  const out = {
    themes: (Array.isArray(r.themes) ? r.themes : []).map(x => ({ theme: tidy(x?.theme, 120), share: Math.max(0, Math.min(100, Math.round(num(x?.share)))) })).filter(x => x.theme).slice(0, 6),
    purposeCarried: tidy(r.purposeCarried, 400),
    commentTone: TONES.includes(r.commentTone) ? r.commentTone : 'none',
    commentNote: tidy(r.commentNote, 300),
    recurring: (Array.isArray(r.recurring) ? r.recurring : []).map(x => tidy(x, 200)).filter(Boolean).slice(0, 4),
    verdict: tidy(r.verdict, 500),
  };
  return out.themes.length || out.purposeCarried || out.verdict ? out : null;
}

// ── The editable text (youtubeAuto) ──

const n = (v) => (v == null ? 'n/a' : Number(v).toLocaleString('en-US'));
const day = (iso) => (iso ? String(iso).slice(0, 10) : '');

export function youtubeText({ channel = null, metrics = null, read = null, resolvedBy = null } = {}) {
  const lines = ['[API Data] YouTube Data API, measured. The read of themes and comments is Claude\'s; check it.', ''];
  if (!channel) {
    lines.push('OFFICIAL CHANNEL', '- No official channel was found. Add the channel URL in the YouTube section if there is one, and run the check again.', '');
  } else {
    const m = metrics || {};
    lines.push('OFFICIAL CHANNEL');
    lines.push(`- ${channel.title}${channel.url ? ` ${channel.url}` : ''}${resolvedBy ? ` (found ${resolvedBy})` : ''}`);
    lines.push(`- Subscribers: ${channel.hiddenSubscribers ? 'hidden' : n(channel.subscribers)}. Videos: ${n(channel.videos)}. Lifetime views: ${n(channel.views)}.`);
    lines.push('');
    lines.push(`RECENT PERFORMANCE (last ${m.videosRead || 0} uploads)`);
    lines.push(`- Cadence: ${m.uploads90 || 0} uploads in the last ${YT_WINDOW_DAYS} days (about ${m.postsPerMonth || 0} a month)${m.lastUploadDays != null ? `; last upload ${m.lastUploadDays} days ago` : ''}.`);
    lines.push(`- Typical views per video: ${n(m.medianViews)}${m.viewsToSubscribers != null ? ` (${Math.round(m.viewsToSubscribers * 100)}% of subscribers)` : ''}.`);
    lines.push(`- Typical engagement: ${m.medianEngagementPct ?? 'n/a'}% of viewers like or comment.`);
    if (m.shortFormShare != null) lines.push(`- Short-form (three minutes or less): ${m.shortFormShare}% of uploads.`);
    if (m.trendPct != null) lines.push(`- Trend: typical views in the last ${YT_WINDOW_DAYS} days are ${m.trendPct >= 0 ? 'up' : 'down'} ${Math.abs(m.trendPct)}% on the ${YT_WINDOW_DAYS} days before.`);
    if (m.top?.length) { lines.push('- Best performers:'); m.top.forEach(v => lines.push(`  - ${v.title} (${n(v.views)} views, ${day(v.publishedAt)}) ${v.url}`)); }
    if (m.bottom?.length) { lines.push('- Weakest:'); m.bottom.forEach(v => lines.push(`  - ${v.title} (${n(v.views)} views, ${day(v.publishedAt)})`)); }
    lines.push('');
  }
  if (read) {
    lines.push('WHAT THE CHANNEL IS ABOUT');
    read.themes.forEach(t => lines.push(`- ${t.theme}${t.share ? ` (about ${t.share}%)` : ''}`));
    if (read.purposeCarried) lines.push(`- Purpose: ${read.purposeCarried}`);
    lines.push('');
  }
  if (channel && metrics) {
    lines.push("THE AUDIENCE'S VOICE");
    lines.push(`- Comment threads read on the most watched videos: ${metrics.commentThreadsRead}.${metrics.brandReplyPct != null ? ` The brand replied in ${metrics.brandReplyPct}% of them.` : ''}`);
    if (read && read.commentTone !== 'none') lines.push(`- Tone: ${read.commentTone}. ${read.commentNote}`);
    (read?.recurring || []).forEach(x => lines.push(`- ${x}`));
    lines.push('');
  }
  const tp = metrics?.thirdPartyTop || [];
  lines.push('VIDEOS BY OTHERS');
  if (tp.length) {
    lines.push(`- ${metrics.thirdPartyVideos} found, ${n(metrics.thirdPartyViews)} views between them.`);
    tp.forEach(v => lines.push(`  - ${v.title}, by ${v.channelTitle} (${n(v.views)} views, ${day(v.publishedAt)}) ${v.url}`));
  } else {
    lines.push('- None found.');
  }
  if (read?.verdict) lines.push('', 'VERDICT', `- ${read.verdict}`);
  return lines.join('\n').trim();
}

// ── What final scoring reads ──

export function youtubePromptBlock(insights) {
  if (!insights || (!insights.channel && !insights.metrics?.thirdPartyVideos)) return '';
  const { channel, metrics: m = {}, read } = insights;
  const out = ['YOUTUBE (YouTube Data API, measured; the read of themes and comments is Claude\'s):'];
  if (channel) {
    out.push(`Channel ${channel.title}: ${channel.hiddenSubscribers ? 'subscribers hidden' : `${n(channel.subscribers)} subscribers`}; ${m.uploads90 || 0} uploads in ${YT_WINDOW_DAYS} days${m.lastUploadDays != null ? `, last ${m.lastUploadDays} days ago` : ''}; typical views ${n(m.medianViews)}${m.viewsToSubscribers != null ? ` (${Math.round(m.viewsToSubscribers * 100)}% of subscribers)` : ''}; engagement ${m.medianEngagementPct ?? 'n/a'}%${m.trendPct != null ? `; views ${m.trendPct >= 0 ? 'up' : 'down'} ${Math.abs(m.trendPct)}% on the prior ${YT_WINDOW_DAYS} days` : ''}.`);
    if (m.commentThreadsRead) out.push(`Comments: ${m.commentThreadsRead} threads read; the brand replied in ${m.brandReplyPct ?? 0}%.${read && read.commentTone !== 'none' ? ` Tone ${read.commentTone}. ${read.commentNote}` : ''}`);
  } else {
    out.push('No official channel was found.');
  }
  if (read?.themes?.length) out.push(`Themes: ${read.themes.map(t => t.theme).join('; ')}.${read.purposeCarried ? ` ${read.purposeCarried}` : ''}`);
  if (m.thirdPartyVideos) out.push(`Videos by others: ${m.thirdPartyVideos}, ${n(m.thirdPartyViews)} views; the biggest: ${m.thirdPartyTop.slice(0, 3).map(v => `${tidy(v.title, 80)} by ${v.channelTitle} (${n(v.views)})`).join('; ')}.`);
  out.push('Use it as evidence: whether the channel carries the brand\'s story and purpose for VISIONARY and SENTIENT; cadence, reach and engagement for AWAKE; the audience\'s voice and whether the brand replies for AWARE and ATTENTIVE; videos by others for AWAKE and REFLECTIVE. Count it once with the social analysis, which has read the same data. A brand with no channel is not penalised beyond what its audiences would expect of it.');
  return out.join('\n');
}

// The figures shown above the YouTube text on the social step.
export function youtubeFigures(insights) {
  const m = insights?.metrics;
  if (!insights?.channel || !m) return [];
  return [
    [n(insights.channel.hiddenSubscribers ? null : insights.channel.subscribers), 'subscribers'],
    [String(m.postsPerMonth ?? 0), 'uploads a month'],
    [n(m.medianViews), 'typical views'],
    [`${m.medianEngagementPct ?? 'n/a'}%`, 'engagement'],
    ...(m.trendPct != null ? [[`${m.trendPct >= 0 ? '+' : ''}${m.trendPct}%`, `views vs prior ${YT_WINDOW_DAYS} days`]] : []),
    ...(m.brandReplyPct != null && m.commentThreadsRead ? [[`${m.brandReplyPct}%`, 'comment threads with a brand reply']] : []),
  ];
}

// ── Calling the endpoint (browser) ──

export async function fetchYouTubeDeep({ brand, website = '', channelUrl = '' }, fetchImpl = fetch) {
  try {
    const q = new URLSearchParams({ mode: 'deep', query: brand, website, ...(channelUrl ? { channel: channelUrl } : {}) });
    const r = await fetchImpl(`/api/youtube?${q}`);
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body.error) return { error: body.error || `HTTP ${r.status}` };
    return body;
  } catch (e) {
    return { error: e?.message || 'unreachable' };
  }
}
