// AI accuracy check (v5.6.0). Claude compares what the AI engines say about a
// brand with what the brand's own website says, and lists the facts the
// engines get wrong or out of date, and the central facts they leave out.
//
// Every error quotes the engine word for word and, where the site settles it,
// the site word for word. A quote that is not in the text it claims to come
// from is dropped, so nothing reaches a client that no engine said.
//
// Pure functions only: the prompt, the parser, texts, the scoring block and
// what the client may see. The runner is at the end and takes callClaude.

import { readJsonLoose } from './outsideIn.js';

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const tidy = (s, n) => clip(String(s ?? '').replace(/[—–]/g, '-'), n);
// Quotation marks and punctuation are ignored when matching quotes, so a
// quote written with single quotes still matches the source (v5.6.2).
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();

export const ENGINE_NAMES = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity', copilot: 'Copilot', grok: 'Grok' };
export const ERROR_KINDS = ['wrong', 'outdated', 'confused'];
export const KIND_WORDS = { wrong: 'Wrong', outdated: 'Out of date', confused: 'Mix-up' };
export const SEVERITIES = ['high', 'medium', 'low'];
export const SEVERITY_WORDS = { high: 'Matters to buyers', medium: 'Worth fixing', low: 'Minor' };

// The stamp and source list the app adds to an automatic answer are not
// part of what the engine said.
const answerBody = (t) => String(t || '').replace(/^\[Asked automatically[^\]]*\]\s*/i, '').replace(/\n\nSources:\n[\s\S]*$/, '');

export function accuracyPrompt({ brand, url, answers = {}, siteText = '', context = '' }) {
  const list = Object.entries(answers).filter(([, t]) => String(t || '').trim());
  return `You are a careful fact-checker at a marketing agency. Below are answers that AI engines gave about ${brand} (${url}), and the text of ${brand}'s own website. Find where the engines get the brand wrong.

Report only these:
- wrong: the engine states a fact the website contradicts (what the company makes or does, who leads it, where it is based, when it was founded, its size, its customers, its certifications or its claims).
- outdated: the engine describes something the website shows has changed (a former name, a product or service no longer offered, an old leader, an old positioning or target).
- confused: the engine mixes the brand up with another company or describes the wrong entity.

Rules:
- Only report an error the website text settles, or a clear mix-up with another company. If the website does not mention a fact, it is not an error, however doubtful it seems.
- engineQuote: the engine's words, copied exactly, no more than 30 words. siteQuote: the website's words that settle it, copied exactly, no more than 30 words (empty only for "confused").
- One entry per distinct error. If several engines make the same error, list each engine in "engines" and quote the first.
- severity: high (a buyer would be misled about what the company does or whether to trust it), medium (a fact a buyer would notice), low (a small detail).
- fix: one sentence on what the brand could do so the engines get it right (a page, a statement, a listing, an update).
Then list up to 5 omissions: central facts the website leads with that none of the engines mention (fact, and siteQuote copied exactly).
Then summary: two sentences on how accurately the engines describe the brand overall.
${context ? `\nWhat the assessor knows about the brand:\n${clip(context, 800)}\n` : ''}
Return JSON only, with no text before or after it. Inside a string value, write any quotation marks as single quotes (') so the JSON stays valid: {"errors":[{"engines":["chatgpt"],"kind":"","severity":"","claim":"","engineQuote":"","siteQuote":"","fix":""}],"omissions":[{"fact":"","siteQuote":""}],"summary":""}
Use these engine ids: ${list.map(([k]) => k).join(', ')}. "claim" is a short plain statement of what the engine got wrong, in your words.

${list.map(([k, t]) => `=== ${ENGINE_NAMES[k] || k} (id: ${k}) ===\n${clip(answerBody(t), 7000)}`).join('\n\n')}

=== WEBSITE TEXT ===
${String(siteText || '').slice(0, 22000)}`;
}

export function normalizeAccuracy(raw, { answers = {}, siteText = '' } = {}) {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const hay = Object.fromEntries(Object.entries(answers).map(([k, t]) => [k, norm(answerBody(t))]));
  const site = norm(siteText);
  const errors = (Array.isArray(r.errors) ? r.errors : []).map(e => ({
    engines: [...new Set((Array.isArray(e?.engines) ? e.engines : [e?.engines]).map(x => String(x || '').toLowerCase()).filter(k => hay[k] !== undefined))],
    kind: ERROR_KINDS.includes(e?.kind) ? e.kind : 'wrong',
    severity: SEVERITIES.includes(e?.severity) ? e.severity : 'medium',
    claim: tidy(e?.claim, 220), engineQuote: tidy(e?.engineQuote, 260), siteQuote: tidy(e?.siteQuote, 260), fix: tidy(e?.fix, 260),
  }))
    // The engine quote must be in one of the named engines' answers (the
    // first is quoted when several make the same error), and the site quote
    // in the site.
    .filter(e => e.engineQuote.length >= 6 && e.engines.some(k => hay[k].includes(norm(e.engineQuote))) && (e.kind === 'confused' ? (!e.siteQuote || site.includes(norm(e.siteQuote))) : (e.siteQuote.length >= 6 && site.includes(norm(e.siteQuote)))))
    .map(e => (e.kind === 'confused' && e.siteQuote && !site.includes(norm(e.siteQuote)) ? { ...e, siteQuote: '' } : e))
    .sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity))
    .slice(0, 12);
  const omissions = (Array.isArray(r.omissions) ? r.omissions : []).map(o => ({ fact: tidy(o?.fact, 200), siteQuote: tidy(o?.siteQuote, 260) }))
    .filter(o => o.fact && o.siteQuote.length >= 6 && site.includes(norm(o.siteQuote))).slice(0, 5);
  const checked = Object.keys(answers).filter(k => String(answers[k] || '').trim());
  const byEngine = Object.fromEntries(checked.map(k => [k, errors.filter(e => e.engines.includes(k)).length]));
  const counts = { high: errors.filter(e => e.severity === 'high').length, medium: errors.filter(e => e.severity === 'medium').length, low: errors.filter(e => e.severity === 'low').length };
  return { errors, omissions, checked, byEngine, counts, summary: tidy(r.summary, 500) };
}

export const engineList = (ids) => {
  const names = ids.map(k => ENGINE_NAMES[k] || k);
  return names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
};

export function accuracyText(a, { ranAt = null } = {}) {
  if (!a) return '';
  const lines = [`[AI accuracy check (Claude compared the answers of ${engineList(a.checked)} with the website text${ranAt ? `, run ${String(ranAt).slice(0, 10)}` : ''}).]`, ''];
  lines.push(a.errors.length ? `${a.errors.length} error${a.errors.length === 1 ? '' : 's'} found: ${a.counts.high} that matter to buyers, ${a.counts.medium} worth fixing, ${a.counts.low} minor.` : 'No errors found against the website.');
  a.errors.forEach(e => lines.push(`- ${KIND_WORDS[e.kind].toUpperCase()}, ${engineList(e.engines)}: ${e.claim} Engine: "${e.engineQuote}"${e.siteQuote ? ` Website: "${e.siteQuote}"` : ''} Fix: ${e.fix}`));
  if (a.omissions.length) lines.push('', 'Left out by every engine:', ...a.omissions.map(o => `- ${o.fact} ("${o.siteQuote}")`));
  if (a.summary) lines.push('', `READ: ${a.summary}`);
  return lines.join('\n');
}

export function accuracyPromptBlock(a) {
  if (!a) return '';
  const head = `AI ACCURACY (the engines' answers checked against the brand's own website; ${engineList(a.checked)} checked): `;
  if (!a.errors.length && !a.omissions.length) return `${head}no errors and no central omissions found. The engines describe the brand as it describes itself: a strength for AWARE and for reputation.`;
  return `${head}${a.errors.length} error${a.errors.length === 1 ? '' : 's'} (${a.counts.high} that matter to buyers). ${a.errors.slice(0, 6).map(e => `${KIND_WORDS[e.kind]} in ${engineList(e.engines)}: ${e.claim}`).join(' ')}${a.omissions.length ? ` Central facts no engine mentions: ${a.omissions.map(o => o.fact).join('; ')}.` : ''}
Use it for AWARE (do the engines know the brand as it is today?), AWAKE (is what they repeat current?) and for reputation and relevance. Errors that matter to buyers weigh most; minor ones barely count. The engines' mistakes are not the brand's conduct: do not mark REFLECTIVE or INTENTIONAL down for them. Count it once.`;
}

// What the client may see.
export function clientAiAccuracy(a) {
  if (!a?.checked?.length) return null;
  return {
    checked: a.checked, counts: a.counts, summary: a.summary,
    errors: a.errors.map(e => ({ engines: e.engines, kind: e.kind, severity: e.severity, claim: e.claim, engineQuote: e.engineQuote, siteQuote: e.siteQuote, fix: e.fix })),
    omissions: a.omissions,
  };
}

// The runner. answers: { engineKey: text }. At least one answer and some
// website text are needed.
export async function runAccuracy({ brand, url, answers = {}, siteText = '', context = '' }, { callClaude }) {
  const usable = Object.fromEntries(Object.entries(answers).filter(([, t]) => String(answerBody(t)).trim().length >= 80));
  if (!Object.keys(usable).length) return { error: 'There are no AI engine answers to check yet.' };
  if (String(siteText || '').trim().length < 200) return { error: 'There is no website text to check against. Read the site in the Website step first.' };
  // v5.6.2: an unreadable answer (usually a stray quotation mark breaking the
  // JSON) or a failed call (Claude busy) is tried once more.
  const prompt = accuracyPrompt({ brand, url, answers: usable, siteText, context });
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const a = normalizeAccuracy(await callClaude(prompt), { answers: usable, siteText });
      if (a) return { ...a, checkedAt: new Date().toISOString() };
      lastError = 'its answer could not be read';
    } catch (e) { lastError = e.message || 'the request failed'; }
  }
  return { error: `Claude could not complete the check: ${lastError}. Try again.` };
}

// The teaser's version (method 2.16): Claude's web read and ChatGPT's buyer
// answer, checked against the pages the teaser read.
export async function teaserAccuracy({ brandName, websiteUrl, context = '' }, { answers = {}, siteText = '', callClaude }) {
  const out = await runAccuracy({ brand: brandName, url: websiteUrl, answers, siteText, context }, { callClaude });
  if (!out.error) return { status: 'ok', ...out };
  // The full assessment's wording points at its steps; the teaser's at its sources.
  const error = /no AI engine answers/.test(out.error) ? "Neither Claude's read nor ChatGPT's answer came back, so there was nothing to check."
    : /no website text/.test(out.error) ? 'The site was not read, so there was nothing to check the answers against.' : out.error;
  return { status: 'failed', error };
}
