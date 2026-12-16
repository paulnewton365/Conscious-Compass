// The Impact Voice Index in the browser (v5.11.0): gather the material, run
// the ChatGPT pass as a background job (through /api/copy-audit, kind
// 'impact'), then score it in code. Used by the teaser, automatically, and by
// the full assessment's Website step.

import { discoverSite } from './copyAuditClient.js';
import { impactSentences, pageMeasures, impactDensity, isImpactNews, impactBrief, normalizeImpact, buildImpactVoice } from './impactVoice.js';

const SUS_RE = /(sustainab|esg|impact|responsib|csr|climate|planet|environment)/i;
const REPORT_RE = /(report|\.pdf)/i;
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const yearsAgoOf = (label) => (/today/i.test(label) ? 0 : Number(String(label).match(/(\d+)/)?.[1] ?? NaN));

const getJson = async (fetchImpl, url, opts) => {
  const r = await fetchImpl(url, opts);
  const d = await r.json().catch(() => ({}));
  return r.ok ? d : { error: d.error || `HTTP ${r.status}`, notConfigured: !!d.notConfigured };
};
const outside = (fetchImpl, body) => getJson(fetchImpl, '/api/outside-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

// The sustainability report, and whether impact lives apart from the brand.
export async function findReport(home, susPageUrl, { fetchImpl = fetch } = {}) {
  const links = [];
  for (const u of [home, susPageUrl].filter(Boolean)) {
    const d = await getJson(fetchImpl, `/api/scrape?url=${encodeURIComponent(u)}&maxChars=2000&links=1`).catch(() => ({}));
    (Array.isArray(d.links) ? d.links : []).forEach(l => links.push({ url: l.url, text: l.text || '' }));
  }
  const homeHost = hostOf(home);
  const sus = links.filter(l => SUS_RE.test(`${l.url} ${l.text}`));
  const otherHost = sus.some(l => hostOf(l.url) && hostOf(l.url) !== homeHost && !/\.pdf($|\?)/i.test(l.url) && !/(linkedin|twitter|x\.com|facebook|instagram|youtube)/i.test(l.url));
  const cand = sus.filter(l => REPORT_RE.test(`${l.url} ${l.text}`)).sort((a, b) => (/\.pdf/i.test(b.url) ? 1 : 0) - (/\.pdf/i.test(a.url) ? 1 : 0));
  let report = null;
  for (const c of cand.slice(0, 3)) {
    const d = await getJson(fetchImpl, `/api/scrape?url=${encodeURIComponent(c.url)}&maxChars=40000`).catch(() => ({}));
    const text = String(d.readable || d.text || '');
    if (text.length > 800) { report = { url: c.url, text: text.slice(0, 40000) }; break; }
  }
  return { report, otherHost };
}

// Brand news over three years, and impact coverage in the last year.
export async function gatherNews(brand, { fetchImpl = fetch } = {}) {
  const q = `"${String(brand).replace(/"/g, '')}"`;
  const spans = [[365, 0, 0], [730, 365, 1], [1095, 730, 2]];
  const [y0, y1, y2, imp] = await Promise.all([
    ...spans.map(([fromDays, toDays]) => outside(fetchImpl, { check: 'news', q, fromDays, toDays })),
    outside(fetchImpl, { check: 'news', q: `${q} (sustainability OR climate OR emissions OR "net zero" OR "social impact")`, fromDays: 365 }),
  ]);
  if ([y0, y1, y2, imp].every(x => x.error)) return { error: y0.error, notConfigured: y0.notConfigured };
  const byYear = [y0, y1, y2].map((r, i) => (r.error ? null : { yearsAgo: spans[i][2], total: r.items.length, impact: r.items.filter(isImpactNews).length })).filter(Boolean);
  const seen = new Set();
  const impactItems = [...(imp.items || []), ...(y0.items || []).filter(isImpactNews)].filter(x => (seen.has(x.link) ? false : seen.add(x.link)));
  return { items: y0.items || [], byYear, impactItems };
}

// What the automatic AI engines say about the brand's impact.
export async function gatherEngines(brand, { fetchImpl = fetch, askClaude = null } = {}) {
  const question = `What is ${brand} doing on sustainability or social impact, and how does that connect to what ${brand} sells? Name specific programmes, targets or results if you know them.`;
  const ask = async (key, name) => {
    const d = await outside(fetchImpl, { check: 'answer', engine: key, question });
    return { key, name, text: d.error ? '' : String(d.text || '').slice(0, 4000), error: d.error || null };
  };
  const runs = [ask('chatgpt', 'ChatGPT'), ask('perplexity', 'Perplexity'), ask('grok', 'Grok')];
  if (askClaude) runs.push(askClaude(question).then(t => ({ key: 'claude', name: 'Claude', text: String(t || '').slice(0, 4000) })).catch(e => ({ key: 'claude', name: 'Claude', text: '', error: e.message })));
  return Promise.all(runs);
}

// Archive copies of the homepage (and about page), as impact density by year.
export function archiveFrom(points) {
  return (points || []).map(p => ({ yearsAgo: yearsAgoOf(p.label), label: p.label, density: p.text ? impactDensity(p.text) : null })).filter(p => Number.isFinite(p.yearsAgo));
}

// Everything the pass needs. `timeline` reuses archive points already
// gathered (the teaser's purpose timeline); otherwise they are fetched.
export async function gatherImpact({ brand, websiteUrl }, { fetchImpl = fetch, onProgress = () => {}, discovery = null, timeline = null, greenClaims = null, askClaude = null } = {}) {
  const home = /^https?:\/\//.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`;
  const disc = discovery || await discoverSite({ websiteUrl: home }, { fetchImpl, onProgress });
  onProgress('Looking for the sustainability report, news, the archive and the AI engines');
  const susPage = disc.pages.find(p => p.area === 'sustainability');
  const [rep, news, engines, wb] = await Promise.all([
    findReport(home, susPage?.url, { fetchImpl }).catch(() => ({ report: null, otherHost: false })),
    gatherNews(brand, { fetchImpl }).catch(e => ({ error: e.message })),
    gatherEngines(brand, { fetchImpl, askClaude }).catch(() => []),
    timeline ? Promise.resolve({ points: timeline }) : outside(fetchImpl, { check: 'wayback', url: home, years: [5, 3, 2, 1, 0] }).catch(() => ({})),
  ]);
  const sentences = impactSentences([...disc.pages, ...(rep.report ? [{ url: rep.report.url, area: 'report', text: rep.report.text.slice(0, 20000) }] : [])]);
  const pageSentences = sentences.filter(s => s.area !== 'report');
  const pageM = {
    ...pageMeasures(disc.pages, pageSentences),
    separation: rep.otherHost ? 'other-host' : (!susPage && rep.report ? 'pdf-only' : null),
  };
  return {
    pages: disc.pages, sentences, pageM, report: rep.report, news: news.error ? null : news, engines,
    archive: archiveFrom(wb.points), greenClaims,
    found: {
      pages: disc.pages.length, sustainabilityPage: !!susPage, report: !!rep.report, news: !news.error, newsError: news.error || null,
      engines: engines.filter(e => e.text).map(e => e.name), archive: archiveFrom(wb.points).filter(p => p.density != null).length,
    },
  };
}

const post = (body, fetchImpl) => getJson(fetchImpl, '/api/copy-audit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function startImpactJob({ brand, url, sector }, gathered, { fetchImpl = fetch, full = false } = {}) {
  const brief = impactBrief({ brand, url, sector, sentences: gathered.sentences, pages: gathered.pages, report: gathered.report, engines: gathered.engines, news: gathered.news, full });
  return post({ action: 'start', kind: full ? 'impact-full' : 'impact', brief }, fetchImpl);
}

const materialOf = (g) => [...g.pages.map(p => p.text), g.report?.text || '', ...g.engines.map(e => e.text)].join('\n');

export async function waitForImpact(id, gathered, { fetchImpl = fetch, full = false, every = 8000, limitMs = 15 * 60000, onProgress = () => {}, sleep = (ms) => new Promise(r => setTimeout(r, ms)), cancelled = () => false } = {}) {
  const started = Date.now();
  for (;;) {
    if (cancelled()) return { error: 'Stopped.' };
    const d = await post({ action: 'status', id }, fetchImpl);
    if (d.status === 'completed') {
      const judged = normalizeImpact(d.text, { material: materialOf(gathered), sentences: gathered.sentences, engines: gathered.engines });
      if (!judged) return { error: 'The Impact Voice pass came back in a shape that could not be read. Run it again.' };
      return { impactVoice: buildImpactVoice({ gathered, judged, full, model: d.model || null }) };
    }
    if (d.status === 'failed' || (d.error && !d.status)) return { error: d.error || 'The Impact Voice pass failed.' };
    if (Date.now() - started > limitMs) return { error: 'The Impact Voice pass is taking longer than expected. Check again later.', pending: true };
    onProgress(`ChatGPT is reading the impact story (${Math.round((Date.now() - started) / 60000)} min)`);
    await sleep(every);
  }
}

// The whole run, start to finish.
export async function runImpactVoice({ brand, websiteUrl, sector }, opts = {}) {
  const { fetchImpl = fetch, onProgress = () => {}, full = false } = opts;
  const gathered = await gatherImpact({ brand, websiteUrl }, opts);
  if (!gathered.pages.length) return { error: 'The website could not be read.' };
  onProgress('Starting the ChatGPT pass');
  const job = await startImpactJob({ brand, url: websiteUrl, sector }, gathered, { fetchImpl, full });
  if (job.error) return { error: job.error };
  return waitForImpact(job.id, gathered, { ...opts, full });
}
