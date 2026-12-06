// Agreement between the AI engines (framework 2.18, v4.23.0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ac from '../src/lib/aiConvergence.js';
import { FRAMEWORK_VERSION, ATTRIBUTES } from '../src/data/rubric.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const all = (n) => Object.fromEntries(ac.QUERY_POINTS.map(p => [p.id, n]));
const es = (map) => ({ engines: Object.fromEntries(Object.entries(map).map(([k, scores]) => [k, { scores, discoverability: null, confused: false, headline: `${k} says x.` }])), notes: {} });

test('framework 2.19; every attribute the questions map to exists', () => {
  assert.equal(FRAMEWORK_VERSION, '2.19');
  const ids = ATTRIBUTES.map(a => a.id);
  ac.QUERY_POINTS.forEach(p => p.attrs.forEach(a => assert.ok(ids.includes(a), `${p.id} -> ${a}`)));
  assert.equal(ac.QUERY_POINTS.length, 9, 'the nine questions of the engine prompt');
  assert.deepEqual(ac.AI_ENGINES.map(e => e.key), ['claude', 'chatgpt', 'gemini', 'perplexity', 'copilot', 'grok']);
});

test('convergence lifts a little, divergence costs more, and nothing happens with fewer than three engines', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(ac.modifierForSpread), [2, 2, 1, 0, -1.5, -3, -4]);
  const agree = ac.convergenceFrom(es({ claude: all(7), chatgpt: all(7), gemini: all(8) }));
  assert.equal(agree.applies, true);
  assert.equal(agree.index, 89);
  assert.equal(agree.modifiers.COGENT, 2);
  assert.ok(agree.points.every(p => p.agreement === 'converge'));
  const split = ac.convergenceFrom(es({ claude: all(9), chatgpt: all(3), gemini: all(6), grok: all(4) }));
  assert.equal(split.modifiers.REFLECTIVE, -4);
  assert.ok(split.points.every(p => p.agreement === 'diverge'));
  const two = ac.convergenceFrom(es({ claude: all(9), chatgpt: all(2) }));
  assert.equal(two.applies, false);
  assert.deepEqual(two.modifiers, {});
});

test('the adjustment is applied in code from 2.18, recorded, and never applied to earlier scores', () => {
  const scores = Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 60 }]));
  const split = es({ claude: all(9), chatgpt: all(3), gemini: all(6) });
  const now = ac.applyAiConvergence(scores, split, '2.18');
  assert.equal(now.COGENT.score, 56);
  assert.equal(now.COGENT.aiConvergenceApplied, -4);
  assert.equal(now.ATTENTIVE.score, 60, 'no question measures Attentive');
  assert.equal(now.aiConvergence.applies, true);
  assert.equal(now.aiConvergence.points.length, 9);
  assert.equal(ac.applyAiConvergence(scores, split, '2.17'), scores, 'before 2.18: untouched');
  const agree = ac.applyAiConvergence(scores, es({ claude: all(8), chatgpt: all(8), gemini: all(8), grok: all(8) }), '2.18');
  assert.equal(agree.VISIONARY.score, 62);
  // Findings stay the thrust: the most it can move any attribute is +2 or -4.
  assert.ok(ATTRIBUTES.every(a => Math.abs(now[a.id].score - 60) <= 4 && agree[a.id].score - 60 <= 2));
});

test('the scorer is asked to score each engine on its own, and its answer is read safely', () => {
  const p = ac.engineScoringPrompt('MKB', [{ name: 'Claude', text: 'a' }, { name: 'Grok', text: 'b' }]);
  assert.match(p, /Do not smooth the scores toward each other/);
  assert.match(p, /=== GROK ===/);
  const raw = JSON.stringify({ engines: { Claude: { scores: { ...all(7), purpose: 11 }, discoverability: 6, confused: false, headline: 'Clear — and specific.' }, Grok: { scores: all(null) } }, notes: { values: 'Engines split on values.' } });
  const parsed = ac.parseEngineScores(`Here: ${raw}`, ['claude', 'grok']);
  assert.deepEqual(Object.keys(parsed.engines), ['claude'], 'an engine with no scores is left out');
  assert.equal(parsed.engines.claude.scores.purpose, null, 'out of range is no score');
  assert.ok(!parsed.engines.claude.headline.includes('—'));
  assert.equal(parsed.notes.values, 'Engines split on values.');
  assert.equal(ac.parseEngineScores('nonsense'), null);
});

test('the scoring prompt names every engine and says findings come first', () => {
  const b = ac.convergencePromptBlock(es({ claude: all(9), chatgpt: all(3), gemini: all(6), copilot: all(5), perplexity: all(6), grok: all(4) }));
  ['Claude', 'ChatGPT', 'Gemini', 'Perplexity', 'Copilot', 'Grok'].forEach(n => assert.match(b, new RegExp(`- ${n}: `)));
  assert.match(b, /every engine below must be considered/);
  assert.match(b, /Score on the findings first/);
  assert.match(b, /do not add one yourself/);
});

test('wiring: scored with the synthesis, backstopped at scoring, applied after the lift, charted in both reports', () => {
  assert.ok(app.includes('const [result, engineScores] = await Promise.all([callClaude(prompt, apiKey), scoreEngineAnswers(project.brandName, answers, apiKey)]);'));
  assert.ok(app.includes('Consider every AI engine response above; none may be left out.'));
  assert.ok(app.includes('const engineScores = await scoreEngineAnswers(project.brandName, scoringInputs.aiReputation, apiKey);'));
  assert.ok(app.includes('if (ai?.engineScores) parts.push(convergencePromptBlock(ai.engineScores));'));
  assert.ok(app.includes('applyAiConvergence(applyEarnedCreativeLift(applyCampaignModifiers(parsed, level), FRAMEWORK_VERSION), scoringInputs.aiReputation?.engineScores, FRAMEWORK_VERSION)'));
  assert.ok(app.includes('<AiEngineChart engineScores={assessments.aiReputation.engineScores} />'));
  assert.ok(app.includes('<AiEngineChart engineScores={payload.aiEngines} />'));
  // Engine colours: the reference palette's first six slots, no red.
  assert.ok(readFileSync(new URL('../src/lib/aiEngineChart.js', import.meta.url), 'utf8').includes("export const ENGINE_COLORS = { claude: '#257de0', chatgpt: '#f47230', gemini: '#00b894', perplexity: '#f2a600', copilot: '#ee7fac', grok: '#008a17' };"), 'v4.25.6: shared with the Word download');
});

test('v4.25.5: the engines chart is page markup in the report type scale, not a stretched SVG', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
  const start = app.indexOf('function AiEngineChart(');
  const body = app.slice(start, app.indexOf('\n}\n', start));
  assert.ok(!body.includes('<svg'), 'no scaled SVG');
  assert.ok(body.includes('className="dc-ai-grid"') && body.includes('dc-ai-dot'));
  assert.match(css, /\.dc-ai-label \{ font-size: var\(--cc-fs-ui\)/);
  assert.match(css, /\.dc-ai-index strong \{ font: var\(--cc-w-regular\) var\(--cc-fs-num-m\)\/1 var\(--cc-serif\)/);
});

test('v4.25.5: the chart says what the scores, agreement and convergence mean', async () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const ch = await import('../src/lib/aiEngineChart.js');
  const start = app.indexOf('function AiEngineChart(');
  const body = app.slice(start, app.indexOf('\n}\n', start));
  assert.ok(body.includes('data-field="ai-chart-key"') && body.includes('AI_CHART_KEY.map('));
  const key = ch.AI_CHART_KEY.map(([, d]) => d).join(' ');
  assert.match(key, /how clear, specific, well evidenced and favorable a picture/);
  assert.match(key, /Agree: 2 points or less\. Mixed: 3 to 4\. Split: 5 or more\./);
  assert.match(key, /adds up to 2 points to the Compass attributes that question informs, and a split takes off up to 4/);
  assert.deepEqual(ch.SCALE_ENDS, ['Vague or unfavorable', 'Clear and favorable']);
  assert.ok(body.includes('className="dc-ai-informs"'), 'each question names the attribute it informs');
});

test('v4.25.6: the Word download carries the chart, its key and the split notes', async () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  const ch = await import('../src/lib/aiEngineChart.js');
  const all = (n) => Object.fromEntries(ac.QUERY_POINTS.map(p => [p.id, n]));
  const out = ch.aiEngineChartSvg({ engines: { claude: { scores: all(8) }, chatgpt: { scores: all(7) }, copilot: { scores: { ...all(7), reputation: 2 } } }, notes: { reputation: 'Copilot reads old coverage.' } });
  assert.ok(out.svg.startsWith('<svg') && out.svg.includes('Brand understanding') && out.svg.includes('Informs Cogent'));
  assert.ok(out.svg.includes('SPLIT') && out.svg.includes('Vague or unfavorable'));
  assert.ok(!/[—–]/.test(out.svg));
  assert.equal(ch.aiEngineChartSvg(null), null);
  assert.ok(app.includes("const aiChart = aiEngineChartSvg(assessments.aiReputation?.engineScores);"));
  assert.ok(app.includes("...secHead(`Convergence ${aiChart.conv.index ?? 'n/a'}/100`, 'How the AI engines see the brand'),"));
  assert.ok(app.indexOf("'How the AI engines see the brand'),") > app.indexOf("...secHead('Trust, credibility, reputation and authenticity', 'The evidence'),"), 'after The evidence, as on the page');
});
