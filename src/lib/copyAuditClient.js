// The website copy audit in the browser (v5.9.0): Stage 1, page discovery,
// and the Stage 2 job, started and then checked until it finishes.

import { AREAS, pickPages, auditBrief, normalizeAudit, MAX_PAGES } from './copyAudit.js';

const PAGE_CHARS = 6000;
const TOTAL_CHARS = 95000;
const samePage = (a, b) => a.slice(0, 600).replace(/\s+/g, ' ') === b.slice(0, 600).replace(/\s+/g, ' ');

async function readPage(url, fetchImpl, links = false) {
  const r = await fetchImpl(`/api/scrape?url=${encodeURIComponent(url)}&maxChars=${PAGE_CHARS + 2000}${links ? '&links=1' : ''}`);
  const b = await r.json().catch(() => ({}));
  if (!r.ok || !b.text || b.notFound) throw new Error(b.error || `Could not read ${url}`);
  return { url, text: String(b.readable || b.text).slice(0, PAGE_CHARS), links: Array.isArray(b.links) ? b.links : [] };
}

// Stage 1. onProgress(message) reports each step.
export async function discoverSite({ websiteUrl }, { fetchImpl = fetch, onProgress = () => {}, concurrency = 5 } = {}) {
  const home = /^https?:\/\//.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`;
  onProgress('Reading the homepage');
  const homePage = await readPage(home, fetchImpl, true);
  onProgress('Reading the sitemap');
  const sm = await fetchImpl(`/api/scrape?url=${encodeURIComponent(home)}&sitemap=1`).then(r => r.json()).catch(() => ({}));
  const sitemap = Array.isArray(sm.urls) ? sm.urls : [];
  const picks = pickPages(home, homePage.links, sitemap, { max: MAX_PAGES });
  const pages = [{ url: home, area: 'home', areaLabel: 'Homepage', text: homePage.text }];
  let i = 0;
  const failed = [];
  const worker = async () => {
    while (i < picks.length) {
      const p = picks[i++];
      onProgress(`Reading ${pages.length + failed.length} of ${picks.length + 1} pages`);
      try {
        const pg = await readPage(p.url, fetchImpl);
        if (pages.some(x => samePage(x.text, pg.text))) continue;
        pages.push({ url: p.url, area: p.area, areaLabel: AREAS.find(a => a.id === p.area)?.label, text: pg.text });
      } catch { failed.push(p.url); }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  // Order by area, and keep the whole within what one brief can carry.
  const order = AREAS.map(a => a.id);
  pages.sort((a, b) => order.indexOf(a.area) - order.indexOf(b.area));
  let total = 0;
  const kept = pages.filter(p => (total += p.text.length) <= TOTAL_CHARS);
  const found = [...new Set(kept.map(p => p.area))];
  const missing = AREAS.filter(a => a.id !== 'home' && !found.includes(a.id)).map(a => a.label);
  return { pages: kept, found, missing, failed, sitemapUrls: sitemap.length, readAt: new Date().toISOString() };
}

const post = async (body, fetchImpl) => {
  const r = await fetchImpl('/api/copy-audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return r.ok ? d : { error: d.notConfigured ? 'OPENAI_API_KEY is not set.' : (d.error || `HTTP ${r.status}`) };
};

// Stage 2: start the job.
export async function startCopyAudit({ brand, url, sector }, discovery, fetchImpl = fetch) {
  const brief = auditBrief({ brand, url, sector, pages: discovery.pages, missing: discovery.missing });
  return post({ action: 'start', brief }, fetchImpl);
}

// Checks the job every `every` ms until it finishes, fails or times out.
export async function waitForCopyAudit(id, discovery, { fetchImpl = fetch, every = 10000, limitMs = 20 * 60000, onProgress = () => {}, sleep = (ms) => new Promise(r => setTimeout(r, ms)), cancelled = () => false } = {}) {
  const started = Date.now();
  for (;;) {
    if (cancelled()) return { error: 'Stopped.' };
    const d = await post({ action: 'status', id }, fetchImpl);
    if (d.status === 'completed') {
      const a = normalizeAudit(d.text, { pages: discovery.pages });
      if (!a) return { error: 'The audit came back in a shape that could not be read. Run it again.' };
      return { audit: { ...a, pagesRead: discovery.pages.length, pages: a.pages, discovery: { found: discovery.found, missing: discovery.missing, urls: discovery.pages.map(p => ({ url: p.url, area: p.areaLabel })) }, model: d.model, auditedAt: new Date().toISOString() } };
    }
    if (d.status === 'failed' || (d.error && !d.status)) return { error: d.error || 'The audit failed.' };
    if (Date.now() - started > limitMs) return { error: 'The audit is taking longer than expected. Check again later.', pending: true };
    onProgress(`ChatGPT is auditing ${discovery.pages.length} pages (${Math.round((Date.now() - started) / 60000)} min)`);
    await sleep(every);
  }
}
