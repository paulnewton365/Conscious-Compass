// YouTube Data API Proxy - fetches branded channel AND third-party coverage
//
// ?mode=deep (v4.25.0): the right channel (from ?channel= URL or handle,
// else a name search), its last 50 uploads with their statistics, the
// comment threads on its three most watched videos (and whether the brand
// replied), and up to 15 videos by others with their view counts. About 110
// to 210 quota units a run, inside the free daily allowance.
import { requireUser } from './_auth.js';
import { channelRef, shapeVideo } from '../src/lib/youtubeInsights.js';

const YT = 'https://www.googleapis.com/youtube/v3';

export async function deepYouTube({ query, website = '', channel = '' }, { apiKey, fetchImpl = fetch }) {
  const get = async (path, params) => {
    const r = await fetchImpl(`${YT}/${path}?${new URLSearchParams({ ...params, key: apiKey })}`);
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body.error) { const e = new Error(body?.error?.message || `YouTube said HTTP ${r.status}`); e.status = r.status; e.reason = body?.error?.errors?.[0]?.reason; throw e; }
    return body;
  };
  const PARTS = 'snippet,statistics,contentDetails';
  let ch = null;
  let resolvedBy = null;
  const ref = channelRef(channel);
  if (ref?.id) { ch = (await get('channels', { part: PARTS, id: ref.id })).items?.[0] || null; resolvedBy = 'from the channel URL'; }
  else if (ref?.handle) { ch = (await get('channels', { part: PARTS, forHandle: ref.handle })).items?.[0] || null; resolvedBy = 'from the handle'; }
  else if (ref?.username) { ch = (await get('channels', { part: PARTS, forUsername: ref.username })).items?.[0] || null; resolvedBy = 'from the channel URL'; }
  if (!ch) {
    // A name search, scored as before: the closest title wins, if it is close.
    const q = ref?.custom || query;
    const found = await get('search', { part: 'snippet', type: 'channel', q, maxResults: '5' });
    let hint = '';
    try { hint = new URL(/^https?:/i.test(website) ? website : `https://${website}`).hostname.replace(/^www\./, '').split('.')[0].toLowerCase(); } catch { hint = ''; }
    const want = String(q).toLowerCase().replace(/[^a-z0-9]/g, '');
    const scored = (found.items || []).map(it => {
      const t = String(it.snippet?.channelTitle || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      let sc = t === want ? 100 : t.startsWith(want) ? 80 : t.includes(want) ? 50 : (want.includes(t) && t.length > 3 ? 40 : 0);
      if (hint && t.includes(hint)) sc += 30;
      if (/review|news|about/.test(t)) sc -= 30;
      return { id: it.snippet?.channelId, sc };
    }).sort((a, b) => b.sc - a.sc);
    if (scored[0]?.sc >= 50) { ch = (await get('channels', { part: PARTS, id: scored[0].id })).items?.[0] || null; resolvedBy = ref?.custom ? 'by searching the custom URL name' : 'by searching the brand name'; }
  }

  let channelOut = null;
  let uploads = [];
  let commentThreads = [];
  if (ch) {
    const st = ch.statistics || {};
    channelOut = {
      id: ch.id,
      title: ch.snippet?.title || '',
      url: ch.snippet?.customUrl ? `https://www.youtube.com/${ch.snippet.customUrl}` : `https://www.youtube.com/channel/${ch.id}`,
      subscribers: Number(st.subscriberCount) || 0,
      hiddenSubscribers: !!st.hiddenSubscriberCount,
      videos: Number(st.videoCount) || 0,
      views: Number(st.viewCount) || 0,
      publishedAt: ch.snippet?.publishedAt || null,
    };
    const playlist = ch.contentDetails?.relatedPlaylists?.uploads;
    if (playlist) {
      const items = await get('playlistItems', { part: 'contentDetails', playlistId: playlist, maxResults: '50' }).catch(() => ({ items: [] }));
      const ids = (items.items || []).map(i => i.contentDetails?.videoId).filter(Boolean);
      if (ids.length) uploads = ((await get('videos', { part: PARTS, id: ids.join(',') })).items || []).map(shapeVideo);
    }
    // Comments on the three most watched recent uploads. Off comments are skipped.
    const top = [...uploads].sort((a, b) => b.views - a.views).slice(0, 3);
    for (const v of top) {
      try {
        const t = await get('commentThreads', { part: 'snippet,replies', videoId: v.id, maxResults: '30', order: 'relevance', textFormat: 'plainText' });
        (t.items || []).forEach(th => {
          const c = th.snippet?.topLevelComment?.snippet || {};
          const byBrand = (x) => x?.authorChannelId?.value === ch.id;
          if (byBrand(c)) return;
          const replies = th.replies?.comments || [];
          commentThreads.push({ videoId: v.id, text: String(c.textDisplay || '').slice(0, 400), likes: Number(c.likeCount) || 0, brandReplied: replies.some(r => byBrand(r.snippet)) });
        });
      } catch { /* comments off on this video */ }
    }
  }

  // Videos by others, with their statistics.
  let thirdParty = [];
  const vs = await get('search', { part: 'snippet', type: 'video', q: query, maxResults: '15', order: 'relevance' }).catch(() => ({ items: [] }));
  const otherIds = (vs.items || []).filter(i => i.snippet?.channelId !== ch?.id).map(i => i.id?.videoId).filter(Boolean);
  if (otherIds.length) thirdParty = ((await get('videos', { part: 'snippet,statistics', id: otherIds.join(',') }).catch(() => ({ items: [] }))).items || []).map(shapeVideo);

  return { channel: channelOut, resolvedBy, uploads, commentThreads, thirdParty, fetchedAt: new Date().toISOString() };
}

export default async function handler(req, res, { fetchImpl = fetch } = {}) {
  // Callers must be signed in (v3.100.1); see api/_auth.js.
  if (!(await requireUser(req, res, { fetchImpl }))) return;
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { query, website } = req.query;

  if (!query) {
    return res.status(400).json({ error: 'Query parameter is required' });
  }

  const apiKey = process.env.GOOGLE_YOUTUBE_API_KEY || process.env.GOOGLE_PAGESPEED_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: 'YouTube API key not configured' });
  }

  if (req.query?.mode === 'deep') {
    try {
      return res.status(200).json(await deepYouTube({ query, website: website || '', channel: req.query.channel || '' }, { apiKey, fetchImpl }));
    } catch (e) {
      console.error('YouTube deep error:', e);
      const msg = e.reason === 'quotaExceeded' ? 'The YouTube API daily quota is used up. It resets at midnight Pacific time.' : e.message || 'YouTube check failed';
      return res.status(502).json({ error: msg });
    }
  }

  try {
    // Extract domain from website for matching (e.g., "antennagroup" from "antennagroup.com")
    let domainHint = '';
    if (website) {
      try {
        const url = new URL(website.startsWith('http') ? website : 'https://' + website);
        domainHint = url.hostname.replace('www.', '').split('.')[0].toLowerCase();
      } catch { /* unreadable body: fall through to the status */ }
    }

    // 1. SEARCH FOR BRANDED CHANNEL
    // Look for channels that match the brand name closely
    const channelSearchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${encodeURIComponent(query)}&maxResults=5&key=${apiKey}`;
    
    const channelSearchResponse = await fetch(channelSearchUrl);
    const channelSearchData = await channelSearchResponse.json();

    if (channelSearchData.error) {
      return res.status(400).json({ error: channelSearchData.error.message });
    }

    let brandedChannel = null;
    let brandedChannelStats = null;

    // Find the best matching channel (exact or close match to brand name)
    if (channelSearchData.items && channelSearchData.items.length > 0) {
      const queryLower = query.toLowerCase().replace(/[^a-z0-9]/g, '');
      
      // Score each channel on how well it matches
      const scoredChannels = channelSearchData.items.map(item => {
        const titleLower = item.snippet.channelTitle.toLowerCase().replace(/[^a-z0-9]/g, '');
        const descLower = (item.snippet.description || '').toLowerCase();
        
        let score = 0;
        
        // Exact match = highest score
        if (titleLower === queryLower) score += 100;
        // Title starts with brand name
        else if (titleLower.startsWith(queryLower)) score += 80;
        // Title contains brand name
        else if (titleLower.includes(queryLower)) score += 50;
        // Brand name contains title (for abbreviations)
        else if (queryLower.includes(titleLower) && titleLower.length > 3) score += 40;
        
        // Check if domain hint matches
        if (domainHint && titleLower.includes(domainHint)) score += 30;
        
        // Check description for official indicators
        if (descLower.includes('official') || descLower.includes('our channel')) score += 20;
        
        // Penalize if it looks like a third-party channel
        if (titleLower.includes('review') || titleLower.includes('news') || titleLower.includes('about')) score -= 30;
        
        return { item, score };
      });

      // Sort by score and get best match
      scoredChannels.sort((a, b) => b.score - a.score);
      
      // Only accept if score is reasonably high (indicates likely official channel)
      if (scoredChannels[0] && scoredChannels[0].score >= 50) {
        const bestMatch = scoredChannels[0].item;
        const channelId = bestMatch.snippet.channelId;

        // Get channel statistics
        const statsUrl = `https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet,brandingSettings&id=${channelId}&key=${apiKey}`;
        const statsResponse = await fetch(statsUrl);
        const statsData = await statsResponse.json();

        if (statsData.items && statsData.items.length > 0) {
          const channel = statsData.items[0];
          const stats = channel.statistics;
          const snippet = channel.snippet;

          brandedChannel = {
            channelId,
            channelTitle: snippet.title,
            channelUrl: `https://www.youtube.com/channel/${channelId}`,
            customUrl: snippet.customUrl ? `https://www.youtube.com/${snippet.customUrl}` : null,
            description: snippet.description,
            publishedAt: snippet.publishedAt,
            country: snippet.country,
            thumbnail: snippet.thumbnails?.default?.url,
            matchScore: scoredChannels[0].score
          };

          brandedChannelStats = {
            subscriberCount: parseInt(stats.subscriberCount) || 0,
            videoCount: parseInt(stats.videoCount) || 0,
            viewCount: parseInt(stats.viewCount) || 0,
            subscriberCountHidden: stats.hiddenSubscriberCount || false
          };
        }
      }
    }

    // 2. SEARCH FOR THIRD-PARTY COVERAGE (videos ABOUT the brand)
    const videoSearchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&q=${encodeURIComponent(query + ' review OR ' + query + ' explained OR ' + query + ' news')}&maxResults=10&order=relevance&key=${apiKey}`;
    
    const videoSearchResponse = await fetch(videoSearchUrl);
    const videoSearchData = await videoSearchResponse.json();

    let thirdPartyCoverage = [];
    
    if (videoSearchData.items && videoSearchData.items.length > 0) {
      // Filter out videos from the branded channel itself
      const brandedChannelId = brandedChannel?.channelId;
      
      thirdPartyCoverage = videoSearchData.items
        .filter(item => item.snippet.channelId !== brandedChannelId)
        .slice(0, 5)
        .map(item => ({
          videoId: item.id.videoId,
          title: item.snippet.title,
          channelTitle: item.snippet.channelTitle,
          publishedAt: item.snippet.publishedAt,
          description: item.snippet.description?.slice(0, 200),
          thumbnail: item.snippet.thumbnails?.default?.url,
          videoUrl: `https://www.youtube.com/watch?v=${item.id.videoId}`
        }));
    }

    return res.status(200).json({
      query,
      // Branded Channel Results
      hasBrandedChannel: !!brandedChannel,
      brandedChannel,
      brandedChannelStats,
      // Third-Party Coverage Results
      thirdPartyCoverageCount: thirdPartyCoverage.length,
      thirdPartyCoverage,
      // Summary
      summary: {
        hasOfficialPresence: !!brandedChannel,
        subscriberTier: brandedChannelStats 
          ? (brandedChannelStats.subscriberCount >= 100000 ? 'Large (100K+)' 
            : brandedChannelStats.subscriberCount >= 10000 ? 'Medium (10K-100K)'
            : brandedChannelStats.subscriberCount >= 1000 ? 'Small (1K-10K)'
            : 'Minimal (<1K)')
          : 'No channel found',
        thirdPartyCoverage: thirdPartyCoverage.length >= 5 ? 'Strong' 
          : thirdPartyCoverage.length >= 2 ? 'Moderate' 
          : thirdPartyCoverage.length >= 1 ? 'Limited'
          : 'None found'
      },
      fetchedAt: new Date().toISOString()
    });

  } catch (error) {
    console.error('YouTube API error:', error);
    return res.status(500).json({ error: error.message || 'Failed to fetch YouTube data' });
  }
}
