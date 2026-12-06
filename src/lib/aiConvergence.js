// Agreement between the AI engines (framework 2.18, v4.23.0).
//
// Every engine on the AI reputation step answers the same nine questions
// about the brand. Each answer is scored 1 to 10 per question, so the report
// can show where the engines agree and where they do not, and so the
// agreement counts in the Compass scores.
//
// Why it counts: engines that independently describe a brand the same way
// are reading a strong, consistent signal from the web; engines that describe
// it differently are reading a weak or contradictory one. Convergence lifts the
// attributes the questions measure a little; divergence pulls them down more.
// The findings themselves still decide the scores: this is a bounded
// adjustment, applied in code after the scoring, never by the model.

export const CONVERGENCE_FROM = '2.18';
export const MIN_ENGINES = 3;

export const AI_ENGINES = [
  { key: 'claude', name: 'Claude' },
  { key: 'chatgpt', name: 'ChatGPT' },
  { key: 'gemini', name: 'Gemini' },
  { key: 'perplexity', name: 'Perplexity' },
  { key: 'copilot', name: 'Copilot' },
  { key: 'grok', name: 'Grok' },
];

// The nine questions of the engine prompt, and the attributes each measures.
export const QUERY_POINTS = [
  { id: 'understanding', label: 'Brand understanding', attrs: ['COGENT'] },
  { id: 'purpose', label: 'Purpose and mission', attrs: ['VISIONARY'] },
  { id: 'howTheyWork', label: 'How they work', attrs: ['INTENTIONAL'] },
  { id: 'personality', label: 'Personality and voice', attrs: ['SENTIENT'] },
  { id: 'values', label: 'Values', attrs: ['REFLECTIVE'] },
  { id: 'reputation', label: 'Reputation', attrs: ['INTENTIONAL', 'AWARE'] },
  { id: 'authenticity', label: 'Authenticity', attrs: ['REFLECTIVE'] },
  { id: 'relevance', label: 'Relevance', attrs: ['AWARE', 'AWAKE'] },
  { id: 'findability', label: 'Digital presence and findability', attrs: ['COGENT'] },
];

// Before framework 2.19 the engines were asked about reputation and
// credibility apart, with no relevance question. Saved engine scores with a
// credibility score and no relevance score are read with these.
export const LEGACY_QUERY_POINTS = [
  ...QUERY_POINTS.slice(0, 5),
  { id: 'reputation', label: 'Reputation', attrs: ['AWARE'] },
  { id: 'authenticity', label: 'Authenticity', attrs: ['REFLECTIVE'] },
  { id: 'credibility', label: 'Credibility', attrs: ['INTENTIONAL'] },
  QUERY_POINTS[8],
];
const hasScore = (engineScores, id) => Object.values(engineScores?.engines || {}).some(e => e?.scores?.[id] != null);
export const queryPointsFor = (engineScores) => (hasScore(engineScores, 'credibility') && !hasScore(engineScores, 'relevance') ? LEGACY_QUERY_POINTS : QUERY_POINTS);

// Points per question by how far apart the engines' scores are (highest
// minus lowest). Convergence earns up to 2; divergence costs up to 4.
export function modifierForSpread(spread) {
  if (spread == null) return 0;
  if (spread <= 1) return 2;
  if (spread <= 2) return 1;
  if (spread <= 3) return 0;
  if (spread <= 4) return -1.5;
  if (spread <= 5) return -3;
  return -4;
}
export const agreementLabel = (spread) => (spread == null ? null : spread <= 2 ? 'converge' : spread <= 4 ? 'mixed' : 'diverge');

const clampScore = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 10 ? n : null;
};

// The prompt that scores each engine's answer, question by question.
export function engineScoringPrompt(brand, answers) {
  const blocks = answers.map(a => `=== ${a.name.toUpperCase()} ===\n${String(a.text || '').slice(0, 9000)}`).join('\n\n');
  return `Below are answers from ${answers.length} AI engines, each asked the same nine questions about ${brand}: 1 Brand understanding, 2 Purpose and mission, 3 How they work, 4 Personality and voice, 5 Values, 6 Reputation (including credibility), 7 Authenticity, 8 Relevance, 9 Digital presence and findability.

Score each engine's answer to each question from 1 to 10 for how clear, specific, well-evidenced and favourable a picture of the brand that engine gives on that question:
- 9 to 10: a clear, specific picture backed by named evidence, and favourable.
- 6 to 8: a reasonable picture with some specifics, or a clear but mixed one.
- 3 to 5: vague, generic, thin or noticeably mixed.
- 1 to 2: nothing found, the wrong entity, or a clearly negative picture.
Judge each engine only on its own answer. Do not smooth the scores toward each other: if two engines say different things, the scores should differ. If an engine did not answer a question, give null.

Also give, for each engine: its own AI Discoverability Score if it stated one (else null); whether it confused the brand with another entity (true or false); and one sentence on what that engine's answer says about the brand, in plain words.
Then, for each question, one sentence on where the engines agree or differ.

Return ONLY JSON:
{"engines":{"<engine name>":{"scores":{"understanding":n,"purpose":n,"howTheyWork":n,"personality":n,"values":n,"reputation":n,"authenticity":n,"relevance":n,"findability":n},"discoverability":n|null,"confused":false,"headline":"..."}},"notes":{"understanding":"...","purpose":"...","howTheyWork":"...","personality":"...","values":"...","reputation":"...","authenticity":"...","relevance":"...","findability":"..."}}

${blocks}`;
}

// Reads the scorer's JSON into { engines: { key: {...} }, notes }.
export function parseEngineScores(text, keys = AI_ENGINES.map(e => e.key)) {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j;
  try { j = JSON.parse(m[0]); } catch { return null; }
  const byName = Object.fromEntries(Object.entries(j.engines || {}).map(([k, v]) => [k.toLowerCase().replace(/[^a-z]/g, ''), v]));
  const engines = {};
  AI_ENGINES.filter(e => keys.includes(e.key)).forEach(e => {
    const v = byName[e.key] || byName[e.name.toLowerCase().replace(/[^a-z]/g, '')];
    if (!v) return;
    const scores = Object.fromEntries(QUERY_POINTS.map(p => [p.id, clampScore(v.scores?.[p.id])]));
    if (!Object.values(scores).some(x => x != null)) return;
    engines[e.key] = {
      scores,
      discoverability: clampScore(v.discoverability),
      confused: v.confused === true,
      headline: String(v.headline || '').replace(/[—–]/g, '-').trim().slice(0, 300),
    };
  });
  if (!Object.keys(engines).length) return null;
  const notes = Object.fromEntries(QUERY_POINTS.map(p => [p.id, String(j.notes?.[p.id] || '').replace(/[—–]/g, '-').trim().slice(0, 300)]));
  return { engines, notes, scoredAt: new Date().toISOString() };
}

// Spread, agreement and the modifier per question, the index overall, and
// the adjustment per attribute.
export function convergenceFrom(engineScores) {
  const engines = engineScores?.engines || {};
  const keys = AI_ENGINES.map(e => e.key).filter(k => engines[k]);
  const points = queryPointsFor(engineScores).map(p => {
    const scores = Object.fromEntries(keys.map(k => [k, engines[k].scores?.[p.id] ?? null]));
    const vals = Object.values(scores).filter(v => v != null);
    const enough = vals.length >= MIN_ENGINES;
    const min = vals.length ? Math.min(...vals) : null;
    const max = vals.length ? Math.max(...vals) : null;
    const spread = enough ? max - min : null;
    const mean = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
    return { id: p.id, label: p.label, attrs: p.attrs, scores, n: vals.length, min, max, mean, spread, agreement: agreementLabel(spread), modifier: modifierForSpread(spread), note: engineScores?.notes?.[p.id] || '' };
  });
  const measured = points.filter(p => p.spread != null);
  const applies = keys.length >= MIN_ENGINES && measured.length > 0;
  const avgSpread = measured.length ? measured.reduce((a, p) => a + p.spread, 0) / measured.length : null;
  // 100 when every engine gives every question the same score; 0 at the widest spread (9).
  const index = avgSpread == null ? null : Math.round(100 - (avgSpread / 9) * 100);
  const modifiers = {};
  if (applies) {
    const byAttr = {};
    measured.forEach(p => p.attrs.forEach(a => { (byAttr[a] = byAttr[a] || []).push(p.modifier); }));
    Object.entries(byAttr).forEach(([a, mods]) => { modifiers[a] = Math.round(mods.reduce((x, y) => x + y, 0) / mods.length); });
  }
  const confused = keys.filter(k => engines[k].confused);
  return { engineKeys: keys, points, index, avgSpread: avgSpread == null ? null : Math.round(avgSpread * 10) / 10, applies, modifiers, confused };
}

const versionAtLeast = (v, min) => {
  const a = String(v || '').split('.').map(Number); const b = min.split('.').map(Number);
  if (!v || a.some(Number.isNaN)) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d > 0; }
  return true;
};

// Applied after the scoring, the campaign modifiers and the earned creative
// lift. Recorded on each attribute and on the scores, so the report can say
// what moved and why.
export function applyAiConvergence(scores, engineScores, frameworkVersion = null) {
  if (!scores || !versionAtLeast(frameworkVersion, CONVERGENCE_FROM)) return scores;
  const conv = convergenceFrom(engineScores);
  const out = { ...scores };
  if (conv.applies) {
    Object.entries(conv.modifiers).forEach(([id, mod]) => {
      const e = out[id];
      if (!e || typeof e.score !== 'number' || !mod) return;
      const score = Math.max(0, Math.min(100, e.score + mod));
      out[id] = { ...e, aiConvergenceApplied: score - e.score, score };
    });
  }
  out.aiConvergence = {
    applies: conv.applies, index: conv.index, avgSpread: conv.avgSpread, modifiers: conv.modifiers,
    engines: conv.engineKeys,
    points: conv.points.map(p => ({ id: p.id, label: p.label, scores: p.scores, spread: p.spread, agreement: p.agreement, note: p.note })),
    headlines: Object.fromEntries(conv.engineKeys.map(k => [k, engineScores.engines[k].headline || ''])),
    confused: conv.confused,
  };
  return out;
}

// What the scoring prompt reads: every engine, its headline and its scores,
// and where they agree and differ.
export function convergencePromptBlock(engineScores) {
  const conv = convergenceFrom(engineScores);
  if (!conv.engineKeys.length) return '';
  const name = (k) => AI_ENGINES.find(e => e.key === k)?.name || k;
  const rows = conv.engineKeys.map(k => {
    const e = engineScores.engines[k];
    return `- ${name(k)}: ${queryPointsFor(engineScores).map(p => `${p.label} ${e.scores[p.id] ?? '-'}`).join(', ')}.${e.confused ? ' Confused the brand with another entity.' : ''} ${e.headline}`;
  });
  const agree = conv.points.filter(p => p.spread != null).map(p => `- ${p.label}: spread ${p.spread} (${p.agreement})${p.note ? `. ${p.note}` : ''}`);
  return `AI ENGINES, QUESTION BY QUESTION (each engine's answer scored 1 to 10 per question; every engine below must be considered):
${rows.join('\n')}
AGREEMENT BETWEEN THE ENGINES${conv.index != null ? ` (convergence index ${conv.index} of 100)` : ''}:
${agree.join('\n') || '- Fewer than three engines answered: agreement is not measured.'}
Score on the findings first: what the engines and the other sources say about the brand. Then treat agreement as evidence in its own right. Engines that converge are reading a strong, consistent signal: credit it in the attributes those questions measure. Engines that diverge are reading a weak or contradictory one: count it against them, and say so in the rationale. A small adjustment for agreement is applied in code after scoring; do not add one yourself.`;
}
