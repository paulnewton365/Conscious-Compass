// The website copy audit (v5.9.0): Stage 2 of the Corporate Brand &
// Communications Audit. The client sends the brief, with the pages Stage 1
// read; this starts a background ChatGPT job (OpenAI Responses API, web
// search, structured output to one JSON schema) and reports on it until done.
// A background job runs on OpenAI's side, so a long audit outlives this
// function's time limit.
//
// POST { action: 'start', brief }  -> { id, model }
// POST { action: 'status', id }    -> { status, text?, model?, error? }

import { requireUser } from './_auth.js';
import { openaiText } from './outside-in.js';
import { AUDIT_SCHEMA } from '../src/lib/copyAudit.js';
import { IMPACT_SCHEMA } from '../src/lib/impactVoice.js';

// The kinds of background job this runs: the copy audit (v5.9.0) and the
// Impact Voice Index pass (v5.11.0). The index searches the web only in the
// full assessment; the quick read's pass classifies what was gathered.
export const JOBS = {
  audit: { name: 'corporate_brand_audit', schema: AUDIT_SCHEMA, tokens: 40000, search: true },
  impact: { name: 'impact_voice_index', schema: IMPACT_SCHEMA, tokens: 30000, search: false },
  'impact-full': { name: 'impact_voice_index', schema: IMPACT_SCHEMA, tokens: 30000, search: true },
};

export const AUDIT_MODELS = (env = process.env) => [...new Set([env.OPENAI_AUDIT_MODEL, 'gpt-6.2-astra', env.OPENAI_MODEL, 'chat-latest'].filter(Boolean))];
const refused = (status, body) => (status === 400 || status === 404) && /model|not supported|does not exist|unsupported|background/i.test(String(body?.error?.message || ''));

export async function startAudit(brief, { fetchImpl = fetch, env = process.env, kind = 'audit' } = {}) {
  const job = JOBS[kind] || JOBS.audit;
  const key = env.OPENAI_API_KEY;
  if (!key) return { error: 'OPENAI_API_KEY is not set.', notConfigured: true };
  let last = null;
  for (const model of AUDIT_MODELS(env)) {
    const r = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, background: true, store: true,
        input: [{ role: 'user', content: brief }],
        ...(job.search ? { tools: [{ type: 'web_search' }] } : {}),
        text: { format: { type: 'json_schema', name: job.name, schema: job.schema, strict: true } },
        max_output_tokens: job.tokens,
      }),
    });
    const body = await r.json().catch(() => ({}));
    if (r.ok && body.id) return { id: body.id, model: body.model || model };
    last = { error: body?.error?.message || `OpenAI said HTTP ${r.status}`, rateLimited: r.status === 429 };
    if (!refused(r.status, body)) return last;
  }
  return last || { error: 'No OpenAI model accepted the audit.' };
}

export async function auditStatus(id, { fetchImpl = fetch, env = process.env } = {}) {
  const key = env.OPENAI_API_KEY;
  if (!key) return { error: 'OPENAI_API_KEY is not set.', notConfigured: true };
  if (!/^[A-Za-z0-9_-]{6,120}$/.test(String(id || ''))) return { error: 'Not a valid job id.' };
  const r = await fetchImpl(`https://api.openai.com/v1/responses/${id}`, { headers: { Authorization: `Bearer ${key}` } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) return { error: body?.error?.message || `OpenAI said HTTP ${r.status}` };
  if (body.status === 'completed') {
    const { text } = openaiText(body);
    return text ? { status: 'completed', text, model: body.model || null } : { status: 'failed', error: 'ChatGPT finished without an answer.' };
  }
  if (['failed', 'cancelled', 'incomplete'].includes(body.status)) {
    const why = body.error?.message || (body.incomplete_details?.reason === 'max_output_tokens' ? 'it ran out of room before finishing' : body.incomplete_details?.reason) || body.status;
    return { status: 'failed', error: `The audit did not finish: ${why}.` };
  }
  return { status: body.status || 'in_progress' };
}

export default async function handler(req, res) {
  if (!(await requireUser(req, res))) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const b = req.body || {};
  try {
    if (b.action === 'start') {
      const brief = String(b.brief || '');
      if (brief.length < 500) return res.status(400).json({ error: 'The brief is missing.' });
      const out = await startAudit(brief.slice(0, 160000), { kind: JOBS[b.kind] ? b.kind : 'audit' });
      return res.status(out.notConfigured ? 503 : out.error ? (out.rateLimited ? 429 : 502) : 200).json(out);
    }
    if (b.action === 'status') {
      const out = await auditStatus(b.id);
      return res.status(out.notConfigured ? 503 : out.error && !out.status ? 502 : 200).json(out);
    }
    return res.status(400).json({ error: 'Unknown action.' });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'The audit request failed.' });
  }
}
