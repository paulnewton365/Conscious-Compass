// Outside-in evidence (v4.27.0). One endpoint, four reads:
//
// GET  ?check=readiness&url=<site>             robots.txt, llms.txt, homepage, sitemap
// POST { check: 'wayback', url, years }         the homepage and about page from the
//                                               Internet Archive at each year back
// POST { check: 'serp', questions }             Google page one and AI Overview per question
// POST { check: 'answer', engine, question }    one AI engine's answer (perplexity | grok | chatgpt)
// POST { check: 'research', engine, prompt }    a longer, cited answer (perplexity | grok | chatgpt)
// POST { check: 'openai' }                      the admin connection check for ChatGPT
//
// The pure parts (parsing, matching, the texts) live in src/lib/outsideIn.js.
// Callers must be signed in (api/_auth.js). SerpApi, Perplexity and xAI keys
// stay on the server.

import { requireUser } from './_auth.js';
import { readerHeaders } from './scrape.js';
import { readinessChecks, originOf, htmlLinks, htmlToReadable, waybackStamp, AI_ANSWER_PROMPT } from '../src/lib/outsideIn.js';
import { pickAboutLinks } from '../src/lib/aboutContent.js';
import { pickAiOverview } from './audience-questions.js';

const UA = 'Mozilla/5.0 (compatible; ConsciousCompass/4; +https://antennagroup.com)';
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const withTimeout = async (fetchImpl, url, opts, ms) => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await fetchImpl(url, { ...opts, signal: c.signal }); } finally { clearTimeout(t); }
};

async function getTextWith(url, { fetchImpl, timeoutMs = 12000, headers = {} }) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetchImpl(url, { headers, signal: c.signal });
    return { status: r.status, ok: r.ok, text: await r.text().catch(() => '') };
  } catch (e) {
    return { status: 0, ok: false, text: '', error: e.name === 'AbortError' ? 'timed out' : e.message };
  } finally { clearTimeout(t); }
}
async function getText(url, { fetchImpl, timeoutMs = 12000, accept = '*/*' }) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'follow', signal: c.signal });
    const text = await r.text().catch(() => '');
    return { status: r.status, ok: r.ok, text, type: r.headers?.get?.('content-type') || '' };
  } catch (e) {
    return { status: 0, ok: false, text: '', error: e.name === 'AbortError' ? 'timed out' : e.message };
  } finally {
    clearTimeout(t);
  }
}

// ── AI readiness ──
export async function readiness(url, { fetchImpl = fetch, now = Date.now() } = {}) {
  const origin = originOf(url);
  if (!origin) throw new Error('A website address is required.');
  const [robots, llms, home] = await Promise.all([
    getText(`${origin}/robots.txt`, { fetchImpl, accept: 'text/plain' }),
    getText(`${origin}/llms.txt`, { fetchImpl, accept: 'text/plain' }),
    getText(origin, { fetchImpl, accept: 'text/html' }),
  ]);
  const robotsOk = robots.ok && !/<html/i.test(robots.text.slice(0, 500));
  const llmsOk = llms.ok && llms.text.trim().length > 20 && !/<html/i.test(llms.text.slice(0, 500));
  const declared = robotsOk ? (robots.text.match(/^\s*sitemap\s*:\s*(\S+)/gim) || []).map(l => l.replace(/^\s*sitemap\s*:\s*/i, '').trim()) : [];
  const sm = await getText(declared[0] || `${origin}/sitemap.xml`, { fetchImpl, accept: 'application/xml' });
  const out = readinessChecks({
    robots: robotsOk ? robots.text : (robots.status === 404 ? '' : null),
    robotsStatus: robots.status || null,
    llms: llmsOk ? llms.text : null,
    html: home.ok ? home.text : '',
    sitemap: sm.ok ? sm.text : null,
  }, now);
  return { ...out, url: origin, homepageRead: home.ok, checkedAt: new Date(now).toISOString() };
}

// ── Purpose over time ──
// v5.6.2: the Wayback availability API often answers with no snapshot even
// when the site is archived, so the CDX index is asked as well: the last
// capture at or before the date, or failing that the first one after it.
// When the live site will not open to a server (bot protection), "today"
// falls back to the newest archived copy.
export async function closestCapture(target, stamp, { fetchImpl = fetch } = {}) {
  const r = await getText(`https://archive.org/wayback/available?${new URLSearchParams({ url: target, timestamp: stamp })}`, { fetchImpl, timeoutMs: 15000, accept: 'application/json' });
  try { const c = JSON.parse(r.text)?.archived_snapshots?.closest; if (c?.available && c.timestamp) return c.timestamp; } catch { /* try the index */ }
  const cdx = async (range) => {
    const q = await getText(`https://web.archive.org/cdx/search/cdx?${new URLSearchParams({ url: target, output: 'json', fl: 'timestamp', filter: 'statuscode:200', ...range })}`, { fetchImpl, timeoutMs: 20000, accept: 'application/json' });
    try { const rows = JSON.parse(q.text); return Array.isArray(rows) && rows.length > 1 ? String(rows[rows.length - 1][0] || rows[1][0]) : null; } catch { return null; }
  };
  return (await cdx({ to: stamp, limit: '-1' })) || (await cdx({ from: stamp, limit: '1' }));
}
export async function wayback(url, { years = [3, 2, 1, 0], fetchImpl = fetch, now = new Date(), jinaKey = process.env.JINA_API_KEY } = {}) {
  const origin = originOf(url);
  if (!origin) throw new Error('A website address is required.');
  const pageAt = async (target, stamp) => {
    const r = await getText(`https://web.archive.org/web/${stamp}id_/${target}`, { fetchImpl, timeoutMs: 20000, accept: 'text/html' });
    return r.ok && r.text.length > 500 ? r.text : null;
  };
  // v5.6.4: when the archive or the site refuses our server, Jina reads the
  // page for us. It returns text, not HTML, so the about page is skipped.
  const viaReader = async (target) => {
    if (!jinaKey) return null;
    const r = await getTextWith(`https://r.jina.ai/${target}`, { fetchImpl, timeoutMs: 40000, headers: readerHeaders({ key: jinaKey }) });
    const t = String(r.text || '').replace(/^(Title|URL Source|Published Time|Markdown Content):.*$/gim, '').trim();
    return r.ok && t.length > 300 && !/^(Wayback Machine|Hrm\.|Got an HTTP 30\d)/i.test(t) ? t : null;
  };
  const notes = [];
  const points = await Promise.all(years.map(async (y) => {
    const label = y === 0 ? 'Today' : `${y} year${y === 1 ? '' : 's'} ago`;
    const at = new Date(now.getTime() - y * 365.25 * 86400000);
    let html = null; let stamp = null; let archivedToday = false;
    if (y === 0) {
      const live = await getText(origin, { fetchImpl, accept: 'text/html' });
      html = live.ok && live.text.length > 500 ? live.text : null;
      stamp = html ? waybackStamp(now) : null;
      if (!html) {
        const why = live.status || live.error || 'no answer';
        const read = await viaReader(origin);
        if (read) {
          notes.push(`The live site did not open to our server (${why}), so Jina read it.`);
          return { label, date: `${now.toISOString().slice(0, 10)}`, archived: origin, text: `HOMEPAGE\n${read.slice(0, 4000)}` };
        }
        stamp = await closestCapture(origin, waybackStamp(now), { fetchImpl });
        html = stamp ? await pageAt(origin, stamp) : null;
        archivedToday = !!html;
        notes.push(html ? `The live site did not open (${why}), so today is its newest archived copy.` : `The live site did not open (${why}) and has no recent archived copy.`);
      }
    } else {
      stamp = await closestCapture(origin, waybackStamp(at), { fetchImpl });
      html = stamp ? await pageAt(origin, stamp) : null;
      if (!html) {
        // The archive's own address redirects to the nearest copy, so Jina
        // can fetch it even when the archive refuses our server.
        const read = await viaReader(`https://web.archive.org/web/${stamp || waybackStamp(at)}/${origin}`);
        if (read) {
          const st = stamp || waybackStamp(at);
          notes.push(`The archive did not answer our server for ${label}, so Jina read the copy${stamp ? '' : ' nearest that date'}.`);
          return { label, date: `${st.slice(0, 4)}-${st.slice(4, 6)}-${st.slice(6, 8)}`, approximate: !stamp, archived: `https://web.archive.org/web/${st}/${origin}`, text: `HOMEPAGE\n${read.slice(0, 4000)}` };
        }
        notes.push(!stamp ? `No archived copy from ${label} was found.` : `The archived copy from ${label} would not open.`);
      }
    }
    if (!html) return { label, date: null, text: '', archived: null };
    const fromArchive = y !== 0 || archivedToday;
    const about = pickAboutLinks(htmlLinks(html, origin), origin, { max: 1 })[0];
    let aboutText = '';
    if (about?.url) {
      const aboutHtml = fromArchive ? await pageAt(about.url, stamp) : (await getText(about.url, { fetchImpl, accept: 'text/html' })).text;
      aboutText = aboutHtml ? htmlToReadable(aboutHtml, 3000) : '';
    }
    const date = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
    return { label, date, archived: fromArchive ? `https://web.archive.org/web/${stamp}/${origin}` : origin, text: `HOMEPAGE\n${htmlToReadable(html, 2500)}${aboutText ? `\n\nABOUT PAGE\n${aboutText}` : ''}` };
  }));
  return { points, url: origin, notes };
}

// ── Google News for a brand between two dates (v5.11.0, the Impact Voice
// Index): up to 100 articles, for the impact share by year and the outlets.
const usDay = (d) => `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
export async function newsBetween(q, { fromDays, toDays = 0, key = process.env.SERPAPI_API_KEY, fetchImpl = fetch, now = new Date() } = {}) {
  if (!key) return { error: 'SERPAPI_API_KEY is not set.', notConfigured: true };
  const from = new Date(now.getTime() - fromDays * 86400000), to = new Date(now.getTime() - toDays * 86400000);
  const qs = new URLSearchParams({ engine: 'google', tbm: 'nws', q, gl: 'us', hl: 'en', num: '100', tbs: `cdr:1,cd_min:${usDay(from)},cd_max:${usDay(to)}`, api_key: key });
  const r = await withTimeout(fetchImpl, `https://serpapi.com/search.json?${qs}`, {}, 45000);
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.error) return { error: body.error || `SerpApi said HTTP ${r.status}` };
  const items = (Array.isArray(body.news_results) ? body.news_results : []).map(x => ({ title: clip(x.title, 240), snippet: clip(x.snippet, 300), source: clip(typeof x.source === 'string' ? x.source : x.source?.name, 80), link: clip(x.link, 500), date: clip(x.date, 40) })).filter(x => x.title);
  return { items };
}

// ── Google page one and the AI Overview, per question ──
export async function serp(questions, { key, fetchImpl = fetch, gl = 'us', hl = 'en' }) {
  const one = async (q) => {
    const r = await getText(`https://serpapi.com/search.json?${new URLSearchParams({ engine: 'google', q, gl, hl, api_key: key })}`, { fetchImpl, timeoutMs: 30000, accept: 'application/json' });
    let body = {};
    try { body = JSON.parse(r.text); } catch { body = {}; }
    if (!r.ok || body.error) return { question: q, error: body.error || `HTTP ${r.status}` };
    const organic = (Array.isArray(body.organic_results) ? body.organic_results : []).slice(0, 10).map(o => ({ title: clip(o.title, 160), link: o.link, snippet: clip(o.snippet, 240) }));
    let ov = pickAiOverview(body);
    let ovText = (body.ai_overview?.text_blocks || []).map(b => b.snippet || (b.list || []).map(x => x.snippet || x.title).join(' ')).join(' ');
    if (ov.present && ov.token) {
      const r2 = await getText(`https://serpapi.com/search.json?${new URLSearchParams({ engine: 'google_ai_overview', page_token: ov.token, api_key: key })}`, { fetchImpl, timeoutMs: 30000, accept: 'application/json' });
      try {
        const b2 = JSON.parse(r2.text);
        ov = pickAiOverview({ ai_overview: b2.ai_overview || b2 });
        ovText = ((b2.ai_overview || b2).text_blocks || []).map(b => b.snippet || (b.list || []).map(x => x.snippet || x.title).join(' ')).join(' ');
      } catch { /* the overview stays as first seen */ }
    }
    return {
      question: q,
      google: { text: organic.map(o => `${o.title}. ${o.snippet}`).join('\n'), links: organic.map(o => o.link).filter(Boolean) },
      overview: ov.present ? { text: clip(ovText, 4000), links: ov.sources.map(s => `https://${s.domain}`), titles: ov.sources.map(s => s.title) } : null,
    };
  };
  const out = [];
  for (let i = 0; i < questions.length; i += 4) out.push(...await Promise.all(questions.slice(i, i + 4).map(one)));
  return out;
}

// ── ChatGPT through the OpenAI Responses API (v5.5.0) ──
// chat-latest is OpenAI's rolling alias for the model behind everyday
// ChatGPT, so the answer is the closest the API gets to what a buyer sees
// there. OPENAI_MODEL overrides it; if a model is refused, the next is tried.
export const OPENAI_MODELS = (env = process.env) => [...new Set([env.OPENAI_MODEL, 'chat-latest', 'gpt-6.2-astra'].filter(Boolean))];
const modelRefused = (status, body) => (status === 400 || status === 404) && /model|not supported|does not exist|unsupported/i.test(String(body?.error?.message || body?.error?.code || ''));
export function openaiText(body) {
  const out = Array.isArray(body?.output) ? body.output : [];
  const text = body?.output_text || out.filter(o => o.type === 'message').flatMap(o => (o.content || []).map(c => c.text || '')).join('');
  const cited = out.filter(o => o.type === 'message').flatMap(o => (o.content || []).flatMap(c => (c.annotations || []).map(a => a.url)));
  const searched = out.filter(o => o.type === 'web_search_call').flatMap(o => (o.action?.sources || []).map(x => x.url));
  return { text: String(text || '').trim(), links: [...new Set([...cited, ...searched].filter(Boolean))] };
}
export async function askOpenAI(input, { fetchImpl = fetch, env = process.env, maxToolCalls = 2, maxTokens = 4000, ms = 120000 } = {}) {
  const key = env.OPENAI_API_KEY;
  if (!key) return { error: 'OPENAI_API_KEY is not set.', notConfigured: true };
  let last = null;
  for (const model of OPENAI_MODELS(env)) {
    const r = await withTimeout(fetchImpl, 'https://api.openai.com/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model, input: [{ role: 'user', content: input }], tools: [{ type: 'web_search' }], include: ['web_search_call.action.sources'], max_tool_calls: maxToolCalls, max_output_tokens: maxTokens }) }, ms);
    const body = await r.json().catch(() => ({}));
    if (r.ok) {
      const { text, links } = openaiText(body);
      if (!text) return { error: body.status === 'incomplete' ? 'ChatGPT ran out of room before answering. Try again.' : 'ChatGPT returned an empty answer.' };
      return { text, links, model: body.model || model };
    }
    last = { error: body?.error?.message || `OpenAI said HTTP ${r.status}`, rateLimited: r.status === 429 };
    if (!modelRefused(r.status, body)) return last;
  }
  return last || { error: 'No OpenAI model answered.' };
}

// ── One AI engine's answer ──
export async function answer(engine, question, { fetchImpl = fetch }) {
  const prompt = AI_ANSWER_PROMPT(question);
  if (engine === 'chatgpt') {
    try {
      const out = await askOpenAI(prompt, { fetchImpl, maxToolCalls: 2, maxTokens: 4000, ms: 90000 });
      return out.error ? out : { text: clip(out.text, 6000), links: out.links.slice(0, 30) };
    } catch (e) { return { error: e.name === 'AbortError' ? 'ChatGPT took too long.' : (e.message || 'The request failed.') }; }
  }
  if (engine === 'perplexity') {
    const key = process.env.PERPLEXITY_API_KEY;
    if (!key) return { error: 'PERPLEXITY_API_KEY is not set.', notConfigured: true };
    const r = await fetchImpl('https://api.perplexity.ai/v1/agent', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ preset: process.env.PERPLEXITY_ANSWER_PRESET || 'fast', input: prompt }) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return { error: body?.error?.message || `Perplexity said HTTP ${r.status}`, rateLimited: r.status === 429 };
    const out = Array.isArray(body.output) ? body.output : [];
    const text = body.output_text || out.filter(o => o.type === 'message').flatMap(o => (o.content || []).map(c => c.text || '')).join('');
    const links = out.flatMap(o => (o.type === 'search_results' ? (o.results || []).map(x => x.url) : o.type === 'message' ? (o.content || []).flatMap(c => (c.annotations || []).map(a => a.url)) : [])).filter(Boolean);
    return { text: clip(text, 6000), links: [...new Set(links)].slice(0, 30) };
  }
  if (engine === 'grok') {
    const key = process.env.XAI_API_KEY;
    if (!key) return { error: 'XAI_API_KEY is not set.', notConfigured: true };
    const r = await fetchImpl('https://api.x.ai/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: process.env.XAI_MODEL || 'grok-4.7', input: [{ role: 'user', content: prompt }], tools: [{ type: 'web_search' }], max_tool_calls: 2, max_output_tokens: 3000 }) });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) return { error: body?.error?.message || (typeof body?.error === 'string' ? body.error : '') || `xAI said HTTP ${r.status}`, rateLimited: r.status === 429 };
    const out = Array.isArray(body.output) ? body.output : [];
    const text = body.output_text || out.filter(o => o.type === 'message').flatMap(o => (o.content || []).map(c => c.text || '')).join('');
    const links = [...(Array.isArray(body.citations) ? body.citations : []), ...out.flatMap(o => (o.content || []).flatMap(c => (c.annotations || []).map(a => a.url)))].map(x => (typeof x === 'string' ? x : x?.url)).filter(Boolean);
    return { text: clip(text, 6000), links: [...new Set(links)].slice(0, 30) };
  }
  return { error: 'Unknown engine.' };
}

// The AI reputation step's research prompt, asked of Perplexity or Grok
// through their APIs (v5.2.0), so the assessor no longer pastes those two by
// hand. A deeper read than a category answer: more searches, a longer answer,
// and the sources it used listed at the end.
const sourcesBlock = (links) => (links.length ? `\n\nSources:\n${links.map(u => `- ${u}`).join('\n')}` : '');
export async function research(engine, prompt, { fetchImpl = fetch, env = process.env } = {}) {
  const input = String(prompt || '').slice(0, 9000);
  if (!input.trim()) return { error: 'No prompt.' };
  try {
    if (engine === 'perplexity') {
      const key = env.PERPLEXITY_API_KEY;
      if (!key) return { error: 'PERPLEXITY_API_KEY is not set.', notConfigured: true };
      const r = await withTimeout(fetchImpl, 'https://api.perplexity.ai/v1/agent', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ preset: env.PERPLEXITY_RESEARCH_PRESET || 'low', input }) }, 240000);
      const body = await r.json().catch(() => ({}));
      if (!r.ok) return { error: body?.error?.message || `Perplexity said HTTP ${r.status}`, rateLimited: r.status === 429 };
      const out = Array.isArray(body.output) ? body.output : [];
      const text = body.output_text || out.filter(o => o.type === 'message').flatMap(o => (o.content || []).map(c => c.text || '')).join('');
      const links = [...new Set(out.flatMap(o => (o.type === 'search_results' ? (o.results || []).map(x => x.url) : o.type === 'message' ? (o.content || []).flatMap(c => (c.annotations || []).map(a => a.url)) : [])).filter(Boolean))].slice(0, 25);
      if (!text.trim()) return { error: 'Perplexity returned an empty answer.' };
      return { text: String(text).trim().slice(0, 14000) + sourcesBlock(links), links, model: body.model || null };
    }
    if (engine === 'grok') {
      const key = env.XAI_API_KEY;
      if (!key) return { error: 'XAI_API_KEY is not set.', notConfigured: true };
      const r = await withTimeout(fetchImpl, 'https://api.x.ai/v1/responses', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: env.XAI_MODEL || 'grok-4.7', input: [{ role: 'user', content: input }], tools: [{ type: 'web_search' }, { type: 'x_search' }], max_tool_calls: 8, max_output_tokens: 7000 }) }, 250000);
      const body = await r.json().catch(() => ({}));
      if (!r.ok) return { error: body?.error?.message || (typeof body?.error === 'string' ? body.error : '') || `xAI said HTTP ${r.status}`, rateLimited: r.status === 429 };
      const out = Array.isArray(body.output) ? body.output : [];
      const text = body.output_text || out.filter(o => o.type === 'message').flatMap(o => (o.content || []).map(c => c.text || '')).join('');
      const links = [...new Set([...(Array.isArray(body.citations) ? body.citations : []), ...out.flatMap(o => (o.content || []).flatMap(c => (c.annotations || []).map(a => a.url)))].map(x => (typeof x === 'string' ? x : x?.url)).filter(Boolean))].slice(0, 25);
      if (!text.trim()) return { error: 'Grok returned an empty answer.' };
      return { text: String(text).trim().slice(0, 14000) + sourcesBlock(links), links, model: body.model || null };
    }
    if (engine === 'chatgpt') {
      const out = await askOpenAI(input, { fetchImpl, env, maxToolCalls: 8, maxTokens: 9000, ms: 250000 });
      if (out.error) return out;
      const links = out.links.slice(0, 25);
      return { text: out.text.slice(0, 14000) + sourcesBlock(links), links, model: out.model };
    }
    return { error: 'Unknown engine.' };
  } catch (e) {
    return { error: e.name === 'AbortError' ? 'The engine took too long. Try again.' : (e.message || 'The request failed.') };
  }
}

// Share of search and Google ads (v5.4.0), both through SerpApi.
export async function trends(terms, { geo = '', key = process.env.SERPAPI_API_KEY, fetchImpl = fetch } = {}) {
  if (!key) return { error: 'SERPAPI_API_KEY is not set.', notConfigured: true };
  const qs = new URLSearchParams({ engine: 'google_trends', q: terms.join(','), data_type: 'TIMESERIES', date: 'today 12-m', api_key: key });
  if (geo) qs.set('geo', geo);
  const r = await withTimeout(fetchImpl, `https://serpapi.com/search.json?${qs}`, {}, 45000);
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.error) return { error: body.error || `SerpApi said HTTP ${r.status}` };
  return { body };
}
// What people search around a term (v5.6.0): Google Trends related queries,
// the top ones and the rising ones, over twelve months. One term per call.
export async function relatedQueries(term, { geo = '', key = process.env.SERPAPI_API_KEY, fetchImpl = fetch } = {}) {
  if (!key) return { error: 'SERPAPI_API_KEY is not set.', notConfigured: true };
  const qs = new URLSearchParams({ engine: 'google_trends', q: term, data_type: 'RELATED_QUERIES', date: 'today 12-m', api_key: key });
  if (geo) qs.set('geo', geo);
  const r = await withTimeout(fetchImpl, `https://serpapi.com/search.json?${qs}`, {}, 45000);
  const body = await r.json().catch(() => ({}));
  // Too little search for Trends to list anything is an empty answer, not an error.
  if (body.error && /hasn.t returned any results|no results/i.test(body.error)) return { related: { top: [], rising: [] } };
  if (!r.ok || body.error) return { error: body.error || `SerpApi said HTTP ${r.status}` };
  return { related: body.related_queries || { top: [], rising: [] } };
}
export async function googleAds(domain, { key = process.env.SERPAPI_API_KEY, fetchImpl = fetch, region = '' } = {}) {
  if (!key) return { error: 'SERPAPI_API_KEY is not set.', notConfigured: true };
  const qs = new URLSearchParams({ engine: 'google_ads_transparency_center', text: domain, num: '60', api_key: key });
  if (region) qs.set('region', region);
  const r = await withTimeout(fetchImpl, `https://serpapi.com/search.json?${qs}`, {}, 45000);
  const body = await r.json().catch(() => ({}));
  // No ads is an empty answer, not an error.
  if (body.error && /hasn.t returned any results|no results/i.test(body.error)) return { body: { ad_creatives: [], search_information: { total_results: 0 } } };
  if (!r.ok || body.error) return { error: body.error || `SerpApi said HTTP ${r.status}` };
  return { body };
}
export async function googleAdDetails(advertiserId, creativeId, { key = process.env.SERPAPI_API_KEY, fetchImpl = fetch } = {}) {
  const qs = new URLSearchParams({ engine: 'google_ads_transparency_center_ad_details', advertiser_id: advertiserId, creative_id: creativeId, api_key: key });
  const r = await withTimeout(fetchImpl, `https://serpapi.com/search.json?${qs}`, {}, 30000);
  return r.ok ? r.json().catch(() => ({})) : {};
}

export default async function handler(req, res, { fetchImpl = fetch } = {}) {
  if (!(await requireUser(req, res, { fetchImpl }))) return;
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  let b = {};
  if (req.method === 'POST') { try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'The request was not valid JSON.' }); } }
  const check = req.query?.check || b.check;
  try {
    if (check === 'readiness') return res.status(200).json(await readiness(req.query?.url || b.url, { fetchImpl }));
    if (check === 'wayback') return res.status(200).json(await wayback(b.url, { years: Array.isArray(b.years) ? b.years.map(Number).filter(n => n >= 0 && n <= 10).slice(0, 5) : undefined, fetchImpl }));
    if (check === 'serp') {
      const key = process.env.SERPAPI_API_KEY;
      if (!key) return res.status(503).json({ notConfigured: true, error: 'SERPAPI_API_KEY is not set.' });
      const qs = (Array.isArray(b.questions) ? b.questions : []).map(q => clip(q, 200)).filter(Boolean).slice(0, 12);
      if (!qs.length) return res.status(400).json({ error: 'No questions.' });
      return res.status(200).json({ results: await serp(qs, { key, fetchImpl, gl: b.gl || 'us', hl: b.hl || 'en' }) });
    }
    if (check === 'news') {
      const q = clip(b.q, 200);
      if (!q) return res.status(400).json({ error: 'No query.' });
      const fromDays = Math.max(1, Math.min(1500, Number(b.fromDays) || 365)), toDays = Math.max(0, Math.min(fromDays - 1, Number(b.toDays) || 0));
      const out = await newsBetween(q, { fromDays, toDays, fetchImpl });
      return res.status(out.error ? (out.notConfigured ? 503 : 502) : 200).json(out);
    }
    if (check === 'answer') {
      const out = await answer(b.engine, clip(b.question, 300), { fetchImpl });
      return res.status(out.error ? (out.notConfigured ? 503 : out.rateLimited ? 429 : 502) : 200).json(out);
    }
    if (check === 'trends') {
      const terms = (Array.isArray(b.terms) ? b.terms : []).map(t => clip(t, 60)).filter(Boolean).slice(0, 5);
      if (!terms.length) return res.status(400).json({ error: 'No search terms.' });
      const out = await trends(terms, { geo: /^[A-Z]{2}$/.test(String(b.geo || '')) ? b.geo : '', fetchImpl });
      return res.status(out.error ? (out.notConfigured ? 503 : 502) : 200).json(out);
    }
    if (check === 'trendsRelated') {
      const terms = (Array.isArray(b.terms) ? b.terms : []).map(t => clip(t, 60)).filter(Boolean).slice(0, 2);
      if (!terms.length) return res.status(400).json({ error: 'No search terms.' });
      const geo = /^[A-Z]{2}$/.test(String(b.geo || '')) ? b.geo : '';
      const results = await Promise.all(terms.map(async term => ({ term, ...(await relatedQueries(term, { geo, fetchImpl })) })));
      if (results.every(x => x.notConfigured)) return res.status(503).json({ notConfigured: true, error: 'SERPAPI_API_KEY is not set.' });
      return res.status(200).json({ results });
    }
    if (check === 'ads') {
      const domain = clip(String(b.domain || '').replace(/^https?:\/\/(www\.)?/i, '').split('/')[0], 120);
      if (!domain) return res.status(400).json({ error: 'No domain.' });
      const out = await googleAds(domain, { fetchImpl });
      if (out.error) return res.status(out.notConfigured ? 503 : 502).json(out);
      // The words of up to four recent text ads.
      const ids = (out.body.ad_creatives || []).filter(x => String(x.format).toLowerCase() === 'text' && x.ad_creative_id && x.advertiser_id)
        .sort((x, y) => Number(y.last_shown || 0) - Number(x.last_shown || 0)).slice(0, 4).map(x => ({ id: x.ad_creative_id, advertiserId: x.advertiser_id }));
      const details = await Promise.all(ids.map(d => googleAdDetails(clip(d.advertiserId, 40), clip(d.id, 40), { fetchImpl }).catch(() => ({}))));
      return res.status(200).json({ ...out, details });
    }
    if (check === 'research') {
      const out = await research(b.engine, b.prompt, { fetchImpl });
      return res.status(out.error ? (out.notConfigured ? 503 : out.rateLimited ? 429 : 502) : 200).json(out);
    }
    if (check === 'openai') {
      const started = Date.now();
      const out = await askOpenAI('In one sentence, and after one web search: what is the latest news about Antenna Group, the communications agency?', { fetchImpl, maxToolCalls: 1, maxTokens: 1500, ms: 60000 });
      if (out.error) return res.status(out.notConfigured ? 503 : out.rateLimited ? 429 : 502).json(out);
      return res.status(200).json({ ok: true, model: out.model, searched: out.links.length > 0, ms: Date.now() - started });
    }
    return res.status(400).json({ error: 'Unknown check.' });
  } catch (e) {
    console.error('outside-in error:', check, e);
    return res.status(500).json({ error: e.message || 'The check failed.' });
  }
}
