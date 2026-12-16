// What the Compass reads, counted from one list (v5.11.2), so the figures in
// the report draft ("How we read a brand") stay true as checks are added.
// An evidence check is one distinct read that gathers or judges evidence;
// automatic means the app runs it without the assessor pasting anything.
// Add a check here when you add one to the app.

export const EVIDENCE_CHECKS = [
  // Website
  { id: 'website-text', step: 'website', name: 'Website text', auto: true, via: 'Site scrape and Jina' },
  { id: 'website-auto', step: 'website', name: 'Website auto-assessment', auto: true, via: 'Claude' },
  { id: 'website-perplexity', step: 'website', name: 'Perplexity website audit', auto: true, via: 'Perplexity' },
  { id: 'website-grok', step: 'website', name: 'Claims against the X conversation', auto: true, via: 'Grok' },
  { id: 'screenshots', step: 'website', name: 'Screenshots', auto: false, via: 'Assessor' },
  { id: 'pagespeed', step: 'website', name: 'Technical performance audit', auto: true, via: 'Google PageSpeed' },
  { id: 'properties', step: 'website', name: 'Digital property consistency', auto: true, via: 'Google PageSpeed' },
  { id: 'readiness', step: 'website', name: 'AI readiness', auto: true, via: 'Site files' },
  { id: 'timeline', step: 'website', name: 'Purpose over time', auto: true, via: 'Internet Archive' },
  { id: 'green', step: 'website', name: 'Green claims risk', auto: true, via: 'Claude' },
  { id: 'copy-audit', step: 'website', name: 'Website copy audit', auto: true, via: 'ChatGPT' },
  { id: 'impact-voice', step: 'website', name: 'Impact Voice Index', auto: true, via: 'ChatGPT, SerpApi, Internet Archive, four AI engines' },
  // Social
  { id: 'social-health', step: 'social', name: 'Social media health check', auto: true, via: 'Claude' },
  { id: 'linkedin', step: 'social', name: 'LinkedIn', auto: true, via: 'Claude' },
  { id: 'x', step: 'social', name: 'X', auto: true, via: 'Claude' },
  { id: 'instagram', step: 'social', name: 'Instagram', auto: true, via: 'Claude' },
  { id: 'youtube', step: 'social', name: 'YouTube', auto: true, via: 'YouTube Data API' },
  { id: 'other-platforms', step: 'social', name: 'Facebook, TikTok, Bluesky and Substack', auto: true, via: 'Claude' },
  { id: 'channels', step: 'social', name: 'Channels beyond the main four', auto: true, via: 'Bluesky, Podcast Index, Hacker News' },
  { id: 'glassdoor', step: 'social', name: 'Glassdoor', auto: true, via: 'Claude' },
  { id: 'campaigns', step: 'social', name: 'Campaigns', auto: true, via: 'Claude' },
  { id: 'wipo', step: 'social', name: 'Trademark (WIPO)', auto: false, via: 'Assessor' },
  { id: 'social-perplexity', step: 'social', name: 'Perplexity social audit', auto: true, via: 'Perplexity' },
  { id: 'social-grok', step: 'social', name: 'X conversation audit', auto: true, via: 'Grok' },
  { id: 'paid', step: 'social', name: 'Paid media', auto: true, via: 'Google Ads Transparency (SerpApi), Perplexity' },
  { id: 'share-of-search', step: 'social', name: 'Share of search', auto: true, via: 'Google Trends (SerpApi)' },
  { id: 'related-searches', step: 'social', name: 'Related searches', auto: true, via: 'Google Trends (SerpApi)' },
  // AI reputation
  { id: 'claude', step: 'aiReputation', name: 'Claude', auto: true, via: 'Anthropic' },
  { id: 'chatgpt', step: 'aiReputation', name: 'ChatGPT', auto: true, via: 'OpenAI' },
  { id: 'perplexity', step: 'aiReputation', name: 'Perplexity', auto: true, via: 'Perplexity' },
  { id: 'grok', step: 'aiReputation', name: 'Grok', auto: true, via: 'xAI' },
  { id: 'gemini', step: 'aiReputation', name: 'Gemini', auto: false, via: 'Assessor' },
  { id: 'copilot', step: 'aiReputation', name: 'Copilot', auto: false, via: 'Assessor' },
  { id: 'agreement', step: 'aiReputation', name: 'Where the engines agree and differ', auto: true, via: 'Claude' },
  { id: 'accuracy', step: 'aiReputation', name: 'AI accuracy check', auto: true, via: 'Claude' },
  { id: 'category', step: 'aiReputation', name: 'Category visibility', auto: true, via: 'SerpApi, ChatGPT, Perplexity, Grok, Claude' },
  { id: 'wikipedia', step: 'aiReputation', name: 'Wikipedia', auto: true, via: 'Wikipedia and Wikidata' },
  { id: 'reddit', step: 'aiReputation', name: 'Reddit', auto: false, via: 'Assessor' },
  { id: 'trustpilot', step: 'aiReputation', name: 'Trustpilot', auto: true, via: 'Claude' },
  { id: 'google-search', step: 'aiReputation', name: 'Google search page', auto: true, via: 'SerpApi' },
  { id: 'google-news', step: 'aiReputation', name: 'Google News', auto: true, via: 'SerpApi' },
  { id: 'knowledge-graph', step: 'aiReputation', name: 'Google Knowledge Graph', auto: true, via: 'Google Knowledge Graph' },
  { id: 'ai-overview', step: 'aiReputation', name: 'AI Overview citations', auto: true, via: 'SerpApi' },
  { id: 'autocomplete', step: 'aiReputation', name: 'Brand search and autocomplete', auto: true, via: 'SerpApi' },
  { id: 'synthesis', step: 'aiReputation', name: 'AI reputation synthesis', auto: true, via: 'Claude' },
  // Earned media
  { id: 'earned-auto', step: 'earnedMedia', name: 'Earned media auto-assessment', auto: true, via: 'Claude' },
  { id: 'media-audit', step: 'earnedMedia', name: 'Media audit', auto: true, via: 'Perplexity' },
  { id: 'earned-grok', step: 'earnedMedia', name: 'Social pickup on X', auto: true, via: 'Grok' },
  { id: 'proof', step: 'earnedMedia', name: 'Third-party proof', auto: true, via: 'Perplexity' },
  { id: 'audience', step: 'earnedMedia', name: 'What the audience is asking', auto: true, via: 'SerpApi' },
  { id: 'coverage', step: 'earnedMedia', name: 'Additional coverage', auto: false, via: 'Assessor' },
  { id: 'recognition', step: 'earnedMedia', name: 'Recognition and credentials', auto: false, via: 'Assessor' },
  // Scoring
  { id: 'coherence', step: 'scoring', name: 'Campaign coherence', auto: true, via: 'Claude' },
  { id: 'footprint', step: 'scoring', name: 'Brand footprint', auto: true, via: 'Claude' },
  { id: 'earned-creative', step: 'scoring', name: 'Earned creative opportunity', auto: true, via: 'Claude' },
  { id: 'sector-lens', step: 'scoring', name: 'Sector lens', auto: true, via: 'Claude' },
];

// The outside services that feed the evidence.
export const LIVE_SOURCES = ['Anthropic (Claude)', 'OpenAI (ChatGPT)', 'Perplexity', 'xAI (Grok)', 'SerpApi (Google search, News, AI Overviews, Trends, Ads Transparency)', 'Google PageSpeed', 'YouTube Data API', 'Google Knowledge Graph', 'Internet Archive', 'Jina reader', 'Wikipedia', 'Wikidata', 'Bluesky', 'Hacker News', 'Podcast Index'];

export const CHECK_COUNTS = {
  checks: EVIDENCE_CHECKS.length,
  automatic: EVIDENCE_CHECKS.filter(c => c.auto).length,
  sources: LIVE_SOURCES.length,
};
