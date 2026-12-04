// Grok X audits (v4.24.0).
//
// POST { kind, brand, url, context, social, coverage }  runs one audit and returns it
// GET  ?check=1                                         the key, the model and one small X search (v4.24.3)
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
import { grokPrompt, GROK_INSTRUCTIONS, GROK_SCHEMA, GROK_LIMITS, isGrokKind, xWindow, limitKey } from '../src/lib/grokAudits.js';

const XAI = 'https://api.x.ai/v1/responses';
export const DEFAULT_MODEL = 'grok-4.7';
// Under the function's 300 second limit, with room to answer.
const TIMEOUT_MS = 270000;
// A fallback form is only tried with at least this long left, and the
// restate with at least this long (v4.24.8), so the whole run ends inside
// Vercel's five minutes with an answer or a clear reason.
const MIN_FOR_RETRY_MS = 75000;
const MIN_FOR_RESTATE_MS = 40000;

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function buildGrokRequest(input, { now = new Date(), model = DEFAULT_MODEL, structured = true, bare = false, toolCalls = null } = {}) {
  const kind = input.kind;
  const w = xWindow(now);
  const a = {
    brand: clip(input.brand, 120),
    url: clip(input.url, 200),
    context: String(input.context || '').slice(0, 4000),
    social: input.social && typeof input.social === 'object' ? input.social : {},
    coverage: Array.isArray(input.coverage) ? input.coverage.slice(0, 12) : [],
    part: ['pickup', 'share'].includes(input.part) ? input.part : undefined,
  };
  return {
    model,
    input: [
      { role: 'system', content: GROK_INSTRUCTIONS },
      { role: 'user', content: grokPrompt(kind, a, now) + (structured ? '' : '\n\nAnswer with the JSON object only, no other text.') },
    ],
    // bare: the plainest form xAI documents (no date filter, no call cap),
    // tried last when a fuller request is refused. The prompt still names
    // the window and the cap on posts.
    tools: bare ? [{ type: 'x_search' }, { type: 'web_search' }] : [
      { type: 'x_search', from_date: w.from, to_date: w.to },
      { type: 'web_search' },
    ],
    ...(bare ? {} : { max_tool_calls: toolCalls || GROK_LIMITS[limitKey(kind, input.part)].toolCalls }),
    // Room for a full audit after the searches (v4.24.7).
    max_output_tokens: 12000,
    ...(structured ? { text: { format: { type: 'json_schema', name: `grok_${kind}_audit`, schema: GROK_SCHEMA, strict: true } } } : {}),
  };
}

// The answer's JSON, its citations, the posts read and the cost.
// The answer's text, from whichever form xAI returns it in.
export function answerText(body) {
  const output = Array.isArray(body?.output) ? body.output : [];
  if (typeof body?.output_text === 'string' && body.output_text.trim()) return body.output_text;
  return output
    .filter(o => o?.type === 'message' || o?.role === 'assistant')
    .flatMap(o => (Array.isArray(o.content) ? o.content : typeof o.content === 'string' ? [{ text: o.content }] : [])
      .map(c => (typeof c === 'string' ? c : c?.text || '')))
    .join('');
}

// Every top-level JSON object in a text, in order, found by matching braces
// outside strings (v4.25.4). Grok can return more than one in an answer: an
// empty draft followed by the real audit, glued together.
export function jsonObjects(text) {
  const t = String(text || '');
  const found = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { if (depth > 0) inStr = true; continue; }
    if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}' && depth > 0) { depth--; if (depth === 0 && start >= 0) { found.push(t.slice(start, i + 1)); start = -1; } }
  }
  return found;
}

// How much an audit says, to choose the real one over an empty draft.
export function richness(a) {
  if (!a || typeof a !== 'object') return -1;
  const len = (v) => (Array.isArray(v) ? v.filter(x => (typeof x === 'string' ? x.trim() : x)).length : 0);
  return len(a.summary) + 2 * (Array.isArray(a.scorecard) ? a.scorecard.filter(r => Number(r?.score) > 0).length : 0)
    + len(a.voices) + len(a.pickup) + len(a.claims) + len(a.praise) + len(a.complaints)
    + len(a.shareOfConversation?.peers) + (Number(a.volume?.postsRead) > 0 ? 1 : 0) + (a.ownAccount?.handle ? 1 : 0);
}

// Reads the audit JSON out of Grok's text (v4.24.7, v4.25.4): strips code
// fences and the inline citation markers search adds ([[1]](url)), finds
// every object in the text, forgives trailing commas, and keeps the one that
// says the most.
export function readAuditJson(text) {
  const t = String(text || '')
    .replace(/```(?:json)?/gi, '')
    .replace(/\s*\[\[\d+\]\]\([^)\s]*\)/g, '')
    .trim();
  const tryParse = (x) => { try { const v = JSON.parse(x); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
  const whole = tryParse(t);
  const candidates = [whole, ...jsonObjects(t).map(x => tryParse(x) || tryParse(x.replace(/,\s*([}\]])/g, '$1')))].filter(Boolean);
  if (!candidates.length) return null;
  return candidates.reduce((best, c) => (richness(c) > richness(best) ? c : best), candidates[0]);
}

// The answer's text from each message on its own, then all of it together,
// so glued answers are read apart.
export function answerTexts(body) {
  const output = Array.isArray(body?.output) ? body.output : [];
  const parts = output
    .filter(o => o?.type === 'message' || o?.role === 'assistant')
    .flatMap(o => (Array.isArray(o.content) ? o.content : typeof o.content === 'string' ? [{ text: o.content }] : [])
      .map(c => (typeof c === 'string' ? c : c?.text || '')))
    .filter(x => x.trim());
  return [...parts, answerText(body)];
}

export function shapeGrokResult(body) {
  const output = Array.isArray(body?.output) ? body.output : [];
  const text = answerText(body);
  const audit = answerTexts(body).map(readAuditJson).filter(Boolean).reduce((best, c) => (richness(c) > richness(best) ? c : best), null);
  if (!audit) {
    const why = body?.status === 'incomplete' ? ` The answer was cut short (${body?.incomplete_details?.reason || 'incomplete'}).` : !text.trim() ? ' The answer was empty.' : '';
    return { status: 'failed', error: `Grok answered, but its audit could not be read.${why}`, unreadable: true, preview: text.slice(0, 300) };
  }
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

const shapeUsage = (body) => {
  const posts = Number(body?.usage?.server_side_tool_usage_details?.x_posts_fetched);
  return { postsFetched: Number.isFinite(posts) ? posts : null };
};

// One follow-up on the same conversation: the audit again, as JSON only.
export async function restate(prev, { key, model, fetchImpl = fetch, signal, structured = true }) {
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' };
  const ask = {
    model,
    previous_response_id: prev.id,
    input: [{ role: 'user', content: 'Return the audit you just wrote as one JSON object that matches the schema exactly, with no other text, no code fences and no citation markers. Do not search again.' }],
    max_output_tokens: 12000,
    ...(structured ? { text: { format: { type: 'json_schema', name: 'grok_audit_restated', schema: GROK_SCHEMA, strict: true } } } : {}),
  };
  try {
    const r = await fetchImpl(XAI, { method: 'POST', headers, body: JSON.stringify(ask), signal });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) { console.error('grok restate refused', r.status, JSON.stringify(body).slice(0, 400)); return null; }
    const out = shapeGrokResult(body);
    return out.status === 'completed' ? out : null;
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return null;
  }
}

const failMessage = (r, body) => (r.status === 401 || r.status === 403 ? 'xAI rejected the key. Check XAI_API_KEY in Vercel.'
  : r.status === 402 ? 'The xAI account is out of credit. Top it up in the xAI console.'
  : r.status === 429 ? 'xAI is rate limiting requests. Try again in a minute.'
  : body?.error?.message || (typeof body?.error === 'string' ? body.error : '') || `xAI said HTTP ${r.status}.`);

// A request xAI refuses as malformed is asked again in a plainer form:
// first without the structured format (answer in JSON instead), then also
// without the date filter and the call cap (v4.24.3). Key, credit and rate
// problems are not retried.
const refused = (r) => r.status === 400 || r.status === 404 || r.status === 422;
export const ATTEMPTS = [
  { structured: true, label: 'structured output' },
  { structured: false, label: 'JSON in the answer' },
  { structured: false, bare: true, label: 'plain X search' },
];
export async function callGrok(input, { key, model, fetchImpl = fetch, signal, toolCalls = null, deadline = Infinity, now = Date.now }) {
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' };
  const tried = [];
  for (const [i, a] of ATTEMPTS.entries()) {
    if (i > 0 && deadline - now() < MIN_FOR_RETRY_MS) { tried.push(`${a.label}: not tried, too little time left`); break; }
    const r = await fetchImpl(XAI, { method: 'POST', headers, body: JSON.stringify(buildGrokRequest(input, { model, structured: a.structured, bare: !!a.bare, toolCalls })), signal });
    const body = await r.json().catch(() => ({}));
    if (r.ok) return { r, body, attempt: a.label, tried };
    const msg = failMessage(r, body);
    tried.push(`${a.label}: ${msg}`);
    console.error(`grok ${input.kind} refused (${a.label}), HTTP ${r.status}:`, JSON.stringify(body).slice(0, 800));
    if (!refused(r)) return { r, body, attempt: a.label, tried };
  }
  return { r: { ok: false, status: 400 }, body: {}, attempt: null, tried };
}

// Connection check (v4.24.2). Reads the key's own record and the models the
// account can use, says whether the configured model is one, then (v4.24.3)
// makes one small real X search in the audits' own form.
export async function checkConnection(key, res, fetchImpl = fetch) {
  const model = process.env.XAI_MODEL || DEFAULT_MODEL;
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const [k, m] = await Promise.all([
      fetchImpl('https://api.x.ai/v1/api-key', { headers, signal: controller.signal }).then(async r => ({ r, body: await r.json().catch(() => ({})) })),
      fetchImpl('https://api.x.ai/v1/models', { headers, signal: controller.signal }).then(async r => ({ r, body: await r.json().catch(() => ({})) })),
    ]);
    if (!m.r.ok) return res.status(502).json({ configured: true, ok: false, error: failMessage(m.r, m.body) });
    const kb = k.r.ok ? k.body : {};
    if (kb.api_key_blocked || kb.api_key_disabled || kb.team_blocked) return res.status(502).json({ configured: true, ok: false, error: kb.team_blocked ? 'xAI has blocked the team on this key. Check billing in the xAI console.' : 'This key is blocked or disabled in the xAI console.' });
    const ids = (Array.isArray(m.body?.data) ? m.body.data : []).map(x => x?.id).filter(Boolean);
    const hasModel = ids.includes(model);
    if (!hasModel) return res.status(200).json({ configured: true, ok: false, model, keyName: kb.name || null, error: `The key works, but ${model} is not one of its models${ids.length ? ` (it has ${ids.filter(i => /grok/i.test(i)).slice(0, 6).join(', ')})` : ''}. Set XAI_MODEL in Vercel to one of them.` });
    // A live run (v4.24.3): one X search, in the same form the audits use,
    // so a request xAI refuses shows here with its reason. A few cents at most.
    clearTimeout(timeout);
    const live = new AbortController();
    const t2 = setTimeout(() => live.abort(), 120000);
    try {
      const { r, body, attempt, tried } = await callGrok({ kind: 'pulse', brand: 'xAI', url: 'https://x.ai' }, { key, model, fetchImpl, signal: live.signal, toolCalls: 1 });
      if (!r.ok) return res.status(200).json({ configured: true, ok: false, model, keyName: kb.name || null, error: `Key and model are fine, but a test X search failed. ${tried.join(' | ')}` });
      let out = shapeGrokResult(body);
      if (out.status !== 'completed' && body?.id) out = (await restate(body, { key, model, fetchImpl, signal: live.signal, structured: attempt === 'structured output' })) || out;
      if (out.status !== 'completed') return res.status(200).json({ configured: true, ok: false, model, keyName: kb.name || null, error: `A test X search ran (${attempt}) but its answer could not be read. Send this to Claude: ${JSON.stringify(body).slice(0, 400)}` });
      return res.status(200).json({ configured: true, ok: true, model, keyName: kb.name || null, attempt, fallback: attempt !== ATTEMPTS[0].label, postsFetched: out.postsFetched, cost: out.cost });
    } finally {
      clearTimeout(t2);
    }
  } catch (err) {
    return res.status(504).json({ configured: true, ok: false, error: err.name === 'AbortError' ? 'xAI took too long to answer.' : (err.message || 'The check failed.') });
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req, res, { fetchImpl = fetch } = {}) {
  const user = await requireUser(req, res, { fetchImpl });
  if (!user) return;
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const key = process.env.XAI_API_KEY;
  if (!key) return res.status(503).json({ notConfigured: true, error: 'XAI_API_KEY is not set in Vercel.' });
  if (req.method === 'GET' && req.query?.ping === '1') return res.status(200).json({ configured: true });
  if (req.method === 'GET' && req.query?.check === '1') return checkConnection(key, res, fetchImpl);
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let b;
  try { b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'The request was not valid JSON.' }); }
  if (!isGrokKind(b.kind)) return res.status(400).json({ error: 'Unknown audit kind.' });
  if (!String(b.brand || '').trim()) return res.status(400).json({ error: 'A brand name is required.' });

  const model = process.env.XAI_MODEL || DEFAULT_MODEL;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const deadline = Date.now() + TIMEOUT_MS;
    const { r, body, attempt, tried } = await callGrok(b, { key, model, fetchImpl, signal: controller.signal, deadline });
    if (!r.ok) return res.status(502).json({ error: tried.length > 1 ? `xAI refused every form of the request. ${tried.join(' | ')}` : (tried[0]?.replace(/^[^:]+: /, '') || failMessage(r, body)) });
    let out = shapeGrokResult(body);
    if (out.status !== 'completed') {
      console.error(`grok ${b.kind} unreadable (${attempt}):`, JSON.stringify(body).slice(0, 1500));
      // Ask Grok once to restate the answer it just wrote as clean JSON, with
      // no new searches (v4.24.7). It keeps what it found; only the form changes.
      if (body?.id && deadline - Date.now() > MIN_FOR_RESTATE_MS) {
        const again = await restate(body, { key, model, fetchImpl, signal: controller.signal, structured: attempt === 'structured output' });
        if (again) out = { ...again, citations: out.citations || again.citations, postsFetched: shapeUsage(body).postsFetched, restated: true };
        else console.error(`grok ${b.kind} restate failed too`);
      }
    }
    if (out.status !== 'completed') return res.status(502).json({ kind: b.kind, attempt, error: `${out.error}${out.preview ? ` It began: "${out.preview.slice(0, 160)}"` : ''}` });
    return res.status(200).json({ kind: b.kind, attempt, ...out });
  } catch (err) {
    if (err.name === 'AbortError') return res.status(504).json({ error: 'Grok was still searching after four and a half minutes, so the run was stopped. Try again; quieter brands usually finish in one to two minutes.' });
    console.error('grok error:', err);
    return res.status(500).json({ error: err.message || 'The Grok audit failed.' });
  } finally {
    clearTimeout(timeout);
  }
}
