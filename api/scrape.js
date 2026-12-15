// Server-side proxy for Jina Reader.
//
// Fetching r.jina.ai straight from the browser is unreliable: CORS varies by
// response type, and a failed preflight is indistinguishable from an empty
// page. Going through the function keeps the failure legible and lets us cap
// the payload before it reaches the model.

import { requireUser } from './_auth.js';
import { extractLinks, markdownToText, markdownToReadable, looksNotFound } from '../src/lib/aboutContent.js';

// v5.3.0: reading with a Jina key, and harder. Every read drops cookie and
// consent banners and images and waits up to 20 seconds for the page to
// settle. A page that comes back nearly empty, usually because it builds its
// content with JavaScript, is read again in a full browser.
const THIN = 400;
const CLUTTER = '[id*="cookie"], [class*="cookie"], [id*="consent"], [class*="consent"], [id*="onetrust"], [class*="onetrust"], [aria-modal="true"]';
export function readerHeaders({ linksMode = false, browser = false, key = process.env.JINA_API_KEY } = {}) {
  const h = linksMode
    ? { 'Accept': 'application/json', 'X-With-Links-Summary': 'true' }
    : { 'Accept': 'text/plain', 'X-Return-Format': 'text' };
  h['X-Remove-Selector'] = CLUTTER;
  h['X-Retain-Images'] = 'none';
  h['X-Timeout'] = browser ? '30' : '20';
  if (browser) h['X-Engine'] = 'browser';
  if (key) h['Authorization'] = `Bearer ${key}`;
  return h;
}

// The admin connection check: one read of example.com with the key.
export async function checkJina({ fetchImpl = fetch, key = process.env.JINA_API_KEY } = {}) {
  if (!key) return { notConfigured: true };
  try {
    const r = await fetchImpl('https://r.jina.ai/https://example.com', { headers: { Accept: 'application/json', Authorization: `Bearer ${key}`, 'X-Retain-Images': 'none' } });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) return { error: 'Jina rejected the key. Check JINA_API_KEY in Vercel.' };
    if (r.status === 402) return { error: 'The Jina key has run out of credit. Top it up at jina.ai.' };
    if (!r.ok) return { error: d?.readableMessage || d?.message || `Jina said HTTP ${r.status}` };
    return { ok: true, tokens: d?.data?.usage?.tokens ?? null };
  } catch (e) { return { error: e.message || 'Jina could not be reached.' }; }
}

// The URLs a site's sitemap lists (v5.9.0): robots.txt's sitemaps, else
// /sitemap.xml and /sitemap_index.xml; an index is followed one level, page
// sitemaps first. At most 600 addresses, same host only.
const SITEMAP_UA = 'Mozilla/5.0 (compatible; ConsciousCompass/1.0; +https://antennagroup.com)';
async function getXml(u, fetchImpl) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), 12000);
  try { const r = await fetchImpl(u, { headers: { 'User-Agent': SITEMAP_UA, Accept: 'application/xml,text/xml,*/*' }, signal: c.signal }); return r.ok ? await r.text() : ''; } catch { return ''; } finally { clearTimeout(t); }
}
const locs = (xml) => [...String(xml).matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map(m => m[1].trim());
export async function sitemapUrls(origin, fetchImpl = fetch) {
  const host = new URL(origin).hostname.replace(/^www\./, '');
  const robots = await getXml(`${origin}/robots.txt`, fetchImpl);
  const listed = [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map(m => m[1]);
  const starts = [...new Set([...listed, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`])].slice(0, 4);
  const out = new Set();
  for (const sm of starts) {
    const xml = await getXml(sm, fetchImpl);
    if (!xml) continue;
    if (/<sitemapindex/i.test(xml)) {
      const children = locs(xml).sort((a, b) => (/page|post-type|main|site/i.test(b) ? 1 : 0) - (/page|post-type|main|site/i.test(a) ? 1 : 0)).slice(0, 4);
      for (const child of children) locs(await getXml(child, fetchImpl)).forEach(u => out.add(u));
    } else locs(xml).forEach(u => out.add(u));
    if (out.size) break;
  }
  return [...out].filter(u => { try { return new URL(u).hostname.replace(/^www\./, '') === host; } catch { return false; } }).slice(0, 600);
}

export default async function handler(req, res) {
  // Callers must be signed in (v3.100.1); see api/_auth.js.
  if (!(await requireUser(req, res))) return;
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  // links=1 (v4.20.2): also return the page's links and whether it is an
  // error page, so a caller can follow the site's own links rather than guess.
  const { url, maxChars, links: withLinks } = req.query;
  if (req.query.check === 'connection') {
    const out = await checkJina();
    return res.status(out.notConfigured ? 503 : out.error ? 502 : 200).json(out);
  }
  if (!url) return res.status(400).json({ error: 'URL parameter is required' });
  // sitemap=1 (v5.9.0): the page addresses a site lists in its sitemap, for
  // the copy audit's page discovery. Read directly, not through Jina.
  if (req.query.sitemap === '1') {
    try {
      const origin = new URL(String(url).startsWith('http') ? String(url) : `https://${url}`).origin;
      if (/^https?:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)/i.test(origin)) return res.status(400).json({ error: 'That address cannot be read.' });
      return res.status(200).json({ urls: await sitemapUrls(origin) });
    } catch (e) { return res.status(200).json({ urls: [], error: e.message }); }
  }

  // Reject a non-http scheme before the prefix below disguises it: without
  // this, "file:///etc/passwd" becomes "https://file:///etc/passwd", passes
  // the protocol check, and is only stopped by the upstream fetcher.
  if (/^[a-z][a-z0-9+.-]*:/i.test(String(url)) && !/^https?:/i.test(String(url))) {
    return res.status(400).json({ error: 'Only http and https URLs can be scraped.' });
  }

  const target = String(url).startsWith('http') ? String(url) : `https://${url}`;
  try {
    // Reject anything that is not a plain public web address before we hand it
    // to a fetcher: no internal hostnames, no non-http schemes.
    const parsed = new URL(target);
    if (!/^https?:$/.test(parsed.protocol)) {
      return res.status(400).json({ error: 'Only http and https URLs can be scraped.' });
    }
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[?::1)/i.test(parsed.hostname)) {
      return res.status(400).json({ error: 'That address cannot be scraped.' });
    }
  } catch {
    return res.status(400).json({ error: 'That is not a valid URL.' });
  }

  const cap = Math.min(Number(maxChars) || 12000, 30000);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);

  try {
    const linksMode = withLinks === '1';
    // A quick read first; if it is nearly empty, once more in a full browser.
    const read = (browser) => fetch(`https://r.jina.ai/${target}`, { headers: readerHeaders({ linksMode, browser }), signal: controller.signal });
    let r = await read(false);
    let usedBrowser = false;
    if (r.ok) {
      const raw = await r.clone().text();
      let content = raw;
      if (linksMode) { try { const b = JSON.parse(raw); content = String((b?.data || b)?.content || ''); } catch { /* markdown */ } }
      if (markdownToText(content).trim().length < THIN) {
        const again = await read(true).catch(() => null);
        if (again?.ok) { r = again; usedBrowser = true; }
      }
    }

    if (!r.ok) {
      return res.status(502).json({
        error: r.status === 429
          ? 'The scraper is rate limited right now. Wait a moment and try again.'
          : `Could not read that page (HTTP ${r.status}).`,
      });
    }

    if (linksMode) {
      // If the reader sends markdown rather than JSON, read it as the content:
      // the links are taken from the markdown instead, and the page still loads.
      const raw = await r.text();
      let body = null;
      try { body = JSON.parse(raw); } catch { body = null; }
      const data = (body && typeof body === 'object') ? (body.data || body) : {
        content: raw,
        title: /^Title:\s*(.+)$/m.exec(raw)?.[1] || null,
        warning: /^Warning:\s*(.+)$/m.exec(raw)?.[1] || null,
      };
      const content = String(data.content || data.text || '');
      const plain = markdownToText(content);
      if (!plain || plain.trim().length < 40) {
        return res.status(422).json({ error: 'That page returned almost no readable text. It may be script-rendered or blocked.' });
      }
      const trimmedPlain = plain.length > cap ? plain.slice(0, cap) : plain;
      const readable = markdownToReadable(content);
      return res.status(200).json({
        url: data.url || target,
        title: data.title || null,
        // Headings kept, for the website text (v5.3.0).
        readable: readable.length > cap ? readable.slice(0, cap) : readable,
        browser: usedBrowser,
        chars: trimmedPlain.length,
        truncated: plain.length > cap,
        text: trimmedPlain,
        links: extractLinks({ links: data.links, content }),
        notFound: looksNotFound({ warning: data.warning, title: data.title, text: plain }),
      });
    }

    const text = await r.text();
    if (!text || text.trim().length < 40) {
      return res.status(422).json({ error: 'That page returned almost no readable text. It may be script-rendered or blocked.' });
    }

    const trimmed = text.length > cap ? text.slice(0, cap) : text;
    return res.status(200).json({
      url: target,
      chars: trimmed.length,
      truncated: text.length > cap,
      text: trimmed,
      // An error page served in place of content (v4.20.2).
      notFound: looksNotFound({ text }),
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).json({ error: 'The page took too long to read.' });
    }
    console.error('Scrape error:', err);
    return res.status(500).json({ error: err.message || 'Could not read that page.' });
  } finally {
    clearTimeout(timeout);
  }
}
