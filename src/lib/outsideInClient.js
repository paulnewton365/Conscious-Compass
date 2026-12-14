// Outside-in evidence, run from the browser (v4.27.0). Each function calls
// api/outside-in.js (and Claude, through the callClaude the app passes in),
// and returns what the step saves. None throws: failures come back with
// their reason.
import { normalizeTimeline, timelinePrompt, categoryQuestionsPrompt, parseQuestions, categoryResults, CV_SOURCES, AI_ANSWER_PROMPT } from './outsideIn.js';

const post = async (body, fetchImpl) => {
  const r = await fetchImpl('/api/outside-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { error: j.error || `HTTP ${r.status}`, notConfigured: !!j.notConfigured, rateLimited: r.status === 429 };
};

export async function runReadiness(url, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(`/api/outside-in?${new URLSearchParams({ check: 'readiness', url })}`);
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error || `HTTP ${r.status}` };
  } catch (e) { return { error: e.message }; }
}

export async function runTimeline({ brand, url, years }, { callClaude, fetchImpl = fetch } = {}) {
  try {
    const wb = await post({ check: 'wayback', url, years }, fetchImpl);
    if (wb.error) return { error: wb.error };
    // v5.6.2: the reason, not just the outcome. Two moments are needed to
    // compare; one is still read, as where the brand stands now.
    if (!wb.points?.some(p => p.text)) return { error: `Nothing to compare. ${(wb.notes || []).join(' ') || 'No archived copies of the site were found.'}` };
    let t = normalizeTimeline(await callClaude(timelinePrompt({ brand, points: wb.points })), wb.points);
    // One retry when the reading comes back unusable (v5.6.2).
    if (!t) t = normalizeTimeline(await callClaude(timelinePrompt({ brand, points: wb.points })), wb.points);
    return t ? { ...t, url: wb.url, checkedAt: new Date().toISOString() } : { error: 'The archived pages were found, but the reading could not be used.' };
  } catch (e) { return { error: e.message }; }
}

export async function suggestQuestions({ brand, industry, context, site }, { callClaude }) {
  try { return parseQuestions(await callClaude(categoryQuestionsPrompt({ brand, industry, context, site }))); } catch { return []; }
}

// Runs every question through every source, a few at a time.
export async function runCategory({ questions, entities, sources = CV_SOURCES.map(s => s.id) }, { callClaude, fetchImpl = fetch, onProgress = () => {}, concurrency = 4 } = {}) {
  const cells = {};
  let done = 0;
  const total = questions.length * sources.length;
  const tick = () => onProgress(++done, total);
  const jobs = [];
  if (sources.includes('google') || sources.includes('overview')) {
    jobs.push(async () => {
      const r = await post({ check: 'serp', questions }, fetchImpl);
      questions.forEach((q, i) => {
        const x = r.results?.[i];
        if (sources.includes('google')) { cells[`${i}:google`] = x?.google ? { ok: true, ...x.google } : { ok: false, error: x?.error || r.error }; tick(); }
        // No AI Overview on the page is no answer, not an answer without the brand.
        if (sources.includes('overview')) { cells[`${i}:overview`] = x?.overview ? { ok: true, ...x.overview } : { ok: false, none: !x?.error && !r.error, error: x?.error || r.error || null }; tick(); }
      });
    });
  }
  ['chatgpt', 'perplexity', 'grok'].filter(e => sources.includes(e)).forEach(engine => questions.forEach((q, i) => jobs.push(async () => {
    let r = await post({ check: 'answer', engine, question: q }, fetchImpl);
    if (r.rateLimited) { await new Promise(res => setTimeout(res, 8000)); r = await post({ check: 'answer', engine, question: q }, fetchImpl); }
    cells[`${i}:${engine}`] = r.error || !String(r.text || '').trim() ? { ok: false, error: r.error || 'Empty answer.' } : { ok: true, text: r.text, links: r.links || [] };
    tick();
  })));
  if (sources.includes('claude')) questions.forEach((q, i) => jobs.push(async () => {
    try {
      const text = await callClaude(AI_ANSWER_PROMPT(q), { webSearch: true });
      cells[`${i}:claude`] = { ok: true, text: String(text || ''), links: [...String(text || '').matchAll(/https?:\/\/[^\s)\]]+/g)].map(m => m[0]) };
    } catch (e) { cells[`${i}:claude`] = { ok: false, error: e.message }; }
    tick();
  }));
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => { while (next < jobs.length) { const j = jobs[next++]; await j(); } }));
  const results = categoryResults({ questions, cells, entities });
  return { questions, entities, sources, results, checkedAt: new Date().toISOString(), failed: Object.values(cells).filter(c => !c.ok && !c.none).length };
}

// ── The teaser's lighter versions (teaser method 2.11) ──

// Five category questions and the three closest competitors, in one call.
export const teaserCategoryPrompt = ({ brand, url, industry = '' }) => `${brand} (${url})${industry ? ` is in ${industry}` : ''}.
1. Write 5 questions a buyer in its market would type into Google or ask an AI assistant when looking for a company like it, without naming ${brand} or any company: two asking who the leading providers are, two asking how to solve the problem it solves, one comparing approaches.
2. Name the 3 companies it most directly competes with.
Answer with one JSON object only: {"questions": ["..."], "competitors": ["..."]}. US English.`;

export async function teaserCategory({ brandName, websiteUrl, industryName = '' }, { callClaude, fetchImpl = fetch } = {}) {
  try {
    const raw = await callClaude(teaserCategoryPrompt({ brand: brandName, url: websiteUrl, industry: industryName }));
    const t = String(raw || '').replace(/```(?:json)?/gi, '');
    let j = null;
    try { j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { j = null; }
    const questions = (Array.isArray(j?.questions) ? j.questions : []).map(q => String(q).trim()).filter(q => q.length > 8).slice(0, 5);
    if (questions.length < 3) return { status: 'failed', error: 'No category questions came back.' };
    const entities = [{ id: 'brand', name: brandName, domain: websiteUrl }, ...(Array.isArray(j?.competitors) ? j.competitors : []).slice(0, 3).map((n, i) => ({ id: `peer${i}`, name: String(n).slice(0, 80) }))];
    const out = await runCategory({ questions, entities, sources: ['google', 'overview', 'chatgpt', 'perplexity'] }, { callClaude, fetchImpl, concurrency: 4 });
    return out.results?.answered ? { status: 'ok', ...out } : { status: 'failed', error: 'No source answered.' };
  } catch (e) { return { status: 'failed', error: e.message }; }
}

export async function teaserReadiness({ websiteUrl }, fetchImpl = fetch) {
  const r = await runReadiness(websiteUrl, fetchImpl);
  return r.error ? { status: 'failed', error: r.error } : { status: 'ok', ...r };
}

// Three years ago against today.
export async function teaserTimeline({ brandName, websiteUrl }, { callClaude, fetchImpl = fetch } = {}) {
  const t = await runTimeline({ brand: brandName, url: websiteUrl, years: [3, 0] }, { callClaude, fetchImpl });
  return t.error ? { status: 'failed', error: t.error } : { status: 'ok', ...t };
}
