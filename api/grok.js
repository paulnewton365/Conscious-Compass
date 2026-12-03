// Grok X audits (v4.24.0).
//
// POST { kind, brand, url, context, social, coverage }  runs one audit and returns it
// GET  ?ping=1                                          whether XAI_API_KEY is set
//
// Kinds: social (the X conversation about the brand), earned (how coverage
// travelled on X, and share of the X conversation), website (whether the X
// conversation bears out the site's claims) and pulse (a quick read).
// Prompts, schema and the reading of the answer live in
// src/lib/grokAudits.js.
//
// One synchronous call to xAI's Responses API with X search and web search,
// over the last 90 days. X search is billed per post read, so each kind caps
// the searches it may make (max_tool_calls) and the posts it should read.
//
// The key lives in XAI_API_KEY and never reaches the browser. The model is
// XAI_MODEL, or grok-4.7. Callers must be signed in (api/_auth.js).

import { requireUser } from './_auth.js';
import { grokPrompt, GROK_INSTRUCTIONS, GROK_SCHEMA, GROK_LIMITS, isGrokKind, xWindow } from '../src/lib/grokAudits.js';

const XAI = 'https://api.x.ai/v1/responses';
export const DEFAULT_MODEL = 'grok-4.7';
// Under the function's 300 second limit, with room to answer.
const TIMEOUT_MS = 280000;

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function buildGrokRequest(input, { now = new Date(), model = DEFAULT_MODEL, structured = true } = {}) {
  const kind = input.kind;
  const w = xWindow(now);
  const a = {
    brand: clip(input.brand, 120),
    url: clip(input.url, 200),
    context: String(input.context || '').slice(0, 4000),
    social: input.social && typeof input.social === 'object' ? input.social : {},
    coverage: Array.isArray(input.coverage) ? input.coverage.slice(0, 12) : [],
  };
  return {
    model,
    input: [
      { role: 'system', content: GROK_INSTRUCTIONS },
      { role: 'user', content: grokPrompt(kind, a, now) + (structured ? '' : '\n\nAnswer with the JSON object only, no other text.') },
    ],
    tools: [
      { type: 'x_search', from_date: w.from, to_date: w.to },
      { type: 'web_search' },
    ],
    max_tool_calls: GROK_LIMITS[kind].toolCalls,
    ...(structured ? { text: { format: { type: 'json_schema', name: `grok_${kind}_audit`, schema: GROK_SCHEMA, strict: true } } } : {}),
  };
}

// The answer's JSON, its citations, the posts read and the cost.
export function shapeGrokResult(body) {
  const output = Array.isArray(body?.output) ? body.output : [];
  const text = body?.output_text || output
    .filter(o => o?.type === 'message')
    .flatMap(o => (o.content || []).filter(c => c?.type === 'output_text').map(c => c.text || ''))
    .join('');
  let audit = null;
  try { audit = JSON.parse(text); } catch {
    const m = /\{[\s\S]*\}/.exec(text || '');
    if (m) { try { audit = JSON.parse(m[0]); } catch { audit = null; } }
  }
  if (!audit || typeof audit !== 'object') return { status: 'failed', error: 'Grok answered, but its audit could not be read.' };
  const seen = new Set();
  const citations = [];
  const add = (u) => { const url = typeof u === 'string' ? u : u?.url; if (url && !seen.has(url)) { seen.add(url); citations.push(url); } };
  (Array.isArray(body?.citations) ? body.citations : []).forEach(add);
  output.forEach(o => { if (o?.type === 'message') (o.content || []).forEach(c => (c.annotations || []).forEach(add)); });
  const ticks = Number(body?.usage?.cost_in_usd_ticks);
  const posts = Number(body?.usage?.server_side_tool_usage_details?.x_posts_fetched);
  return {
    status: 'completed',
    audit,
    citations: citations.slice(0, 100),
    postsFetched: Number.isFinite(posts) ? posts : null,
    cost: Number.isFinite(ticks) ? Math.round((ticks / 1e10) * 10000) / 10000 : null,
    model: body?.model || null,
  };
}

const failMessage = (r, body) => (r.status === 401 || r.status === 403 ? 'xAI rejected the key. Check XAI_API_KEY in Vercel.'
  : r.status === 402 ? 'The xAI account is out of credit. Top it up in the xAI console.'
  : r.status === 429 ? 'xAI is rate limiting requests. Try again in a minute.'
  : body?.error?.message || (typeof body?.error === 'string' ? body.error : '') || `xAI said HTTP ${r.status}.`);

// A model that refuses the structured format with tools gets the same
// question once more, asked to answer in JSON.
const formatRefused = (r, body) => r.status === 400 && /format|schema|json|structured/i.test(JSON.stringify(body || {}));

export default async function handler(req, res, { fetchImpl = fetch } = {}) {
  const user = await requireUser(req, res, { fetchImpl });
  if (!user) return;
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const key = process.env.XAI_API_KEY;
  if (!key) return res.status(503).json({ notConfigured: true, error: 'XAI_API_KEY is not set in Vercel.' });
  if (req.method === 'GET' && req.query?.ping === '1') return res.status(200).json({ configured: true });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'The request was not valid JSON.' }); }
  if (!isGrokKind(b.kind)) return res.status(400).json({ error: 'Unknown audit kind.' });
  if (!String(b.brand || '').trim()) return res.status(400).json({ error: 'A brand name is required.' });

  const model = process.env.XAI_MODEL || DEFAULT_MODEL;
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const call = (structured) => fetchImpl(XAI, { method: 'POST', headers, body: JSON.stringify(buildGrokRequest(b, { model, structured })), signal: controller.signal })
      .then(async r => ({ r, body: await r.json().catch(() => ({})) }));
    let { r, body } = await call(true);
    if (formatRefused(r, body)) ({ r, body } = await call(false));
    if (!r.ok) return res.status(502).json({ error: failMessage(r, body) });
    const out = shapeGrokResult(body);
    return res.status(out.status === 'completed' ? 200 : 502).json({ kind: b.kind, ...out });
  } catch (err) {
    if (err.name === 'AbortError') return res.status(504).json({ error: 'Grok took too long to answer. Try again.' });
    console.error('grok error:', err);
    return res.status(500).json({ error: err.message || 'The Grok audit failed.' });
  } finally {
    clearTimeout(timeout);
  }
}
