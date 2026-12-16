// Sustainability narrative thesis and framework 2.10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  THESIS_STATEMENT, THESIS_TENETS, parseThesis, progressVoiceVerdict, thesisPromptBlock,
  THESIS_SCHEMA, thesisTextRows, PROGRESS_LEVELS, VOICE_LEVELS,
} from '../src/data/thesis.js';
import { ATTRIBUTES, FRAMEWORK_VERSION } from '../src/data/rubric.js';

const full = (over = {}) => ({
  present: true, summary: 'S', progress: 'strong', voice: 'quiet',
  tenets: Object.fromEntries(THESIS_TENETS.map(t => [t.id, { level: 'surfacing', reason: `why ${t.id}` }])),
  ...over,
});

test('six tenets, each with a name and a test', () => {
  assert.deepEqual(THESIS_TENETS.map(t => t.id), ['inside', 'engine', 'identity', 'personality', 'scars', 'voice']);
  THESIS_TENETS.forEach(t => assert.ok(t.name && t.test.endsWith('?')));
});

test('the thesis statement is carried verbatim into the prompt', () => {
  const p = thesisPromptBlock();
  assert.ok(p.includes(THESIS_STATEMENT));
  assert.ok(THESIS_STATEMENT.startsWith('Sustainability is getting buried.'));
  assert.ok(THESIS_STATEMENT.endsWith('the customers, partners, and markets they are trying to move.'));
  THESIS_TENETS.forEach(t => assert.ok(p.includes(t.name)));
  assert.match(p, /never changes them/);
  assert.ok(!p.includes('calibration rules above'), 'full assessment prompt is not calibrated');
  assert.ok(thesisPromptBlock({ calibrated: true }).includes('evidence this pass could not reach counts neither for nor against'));
  THESIS_TENETS.forEach(t => assert.ok(THESIS_SCHEMA.includes(`"${t.id}"`)));
});

test('verdict is decided in code from progress and voice, for all nine combinations', () => {
  const seen = new Set();
  for (const p of PROGRESS_LEVELS) for (const v of VOICE_LEVELS) {
    const r = progressVoiceVerdict(p, v);
    assert.ok(r.label && r.meaning, `${p}/${v}`);
    seen.add(r.label);
  }
  assert.equal(progressVoiceVerdict('strong', 'quiet').label, 'Whispering', 'the thesis case');
  assert.equal(progressVoiceVerdict('limited', 'loud').label, 'Overclaiming');
  assert.equal(progressVoiceVerdict('strong', 'loud').label, 'Breaking through');
  assert.equal(progressVoiceVerdict('huge', 'quiet'), null);
  assert.ok(seen.size >= 7);
});

test('parse keeps valid ratings, drops malformed ones, and ignores a model-supplied verdict', () => {
  const r = parseThesis(full({ verdict: { label: 'Genius' }, tenets: { ...full().tenets, scars: { level: 'amazing', reason: 'x' }, engine: null } }));
  assert.equal(r.verdict.label, 'Whispering');
  assert.equal(r.tenets.scars, null);
  assert.equal(r.tenets.engine, null);
  assert.equal(r.tenets.inside.level, 'surfacing');
  assert.equal(parseThesis(full({ progress: 'lots' })).verdict, null, 'no verdict without valid ratings');
  assert.equal(parseThesis(null), null);
  assert.equal(parseThesis('text'), null);
});

test('no sustainability narrative is a finding, stated plainly', () => {
  const r = parseThesis({ present: false, summary: 'Nothing observable.' });
  assert.equal(r.present, false);
  assert.deepEqual(r.tenets, {});
  const rows = thesisTextRows(r);
  assert.equal(rows.summary, 'Nothing observable.');
  assert.deepEqual(rows.tenets, []);
});

test('text rows list all six tenets in order, unrated ones marked', () => {
  const rows = thesisTextRows(parseThesis(full({ tenets: { inside: { level: 'breaking', reason: 'r' } } })));
  assert.equal(rows.tenets.length, 6);
  assert.equal(rows.tenets[0].level, 'Breaking through');
  assert.equal(rows.tenets[1].level, 'Not rated');
  assert.match(rows.verdict, /^Whispering: /);
});

// ── Framework 2.10 ──

const orig = (id) => {
  const src = readFileSync(new URL('./fixtures/rubric-2.9-counts.json', import.meta.url), 'utf8');
  return JSON.parse(src)[id];
};

test('framework is 2.12 and stays on benchmark major version 2', () => {
  assert.equal(FRAMEWORK_VERSION, '2.20');   // 2.20: the Impact Voice Index; 2.19: reputation and relevance lenses; 2.18: agreement between the AI engines counts; 2.17: verified Wikipedia; 2.16: search evidence in the steps; 2.15: evidence routing and promise-kept signals; 2.14: search evidence; 2.13: sector lens in full scoring; 2.12: median of three passes
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /const BENCHMARK_RUBRIC_MAJOR = '2';/);
  assert.equal(FRAMEWORK_VERSION.split('.')[0], '2', 'existing 2.x full assessments stay comparable');
  assert.ok(!/parseFloat\([^)]*[Vv]ersion/.test(app), 'no numeric version compare: 2.10 would read as 2.1');
});

// Re-pinned in 2.15: the rubric has grown since 2.9 (promise-kept signals,
// consistency and architecture each scored once), so this guards what the
// thesis added rather than raw counts against 2.9.
test('thesis signals sit in six attributes, strong and weak; Attentive, Cogent and every moderate list have none', () => {
  const thesisish = (arr) => arr.filter(x => /ustainab/.test(x)).length;
  for (const a of ATTRIBUTES) {
    if (['ATTENTIVE', 'COGENT'].includes(a.id)) {
      assert.equal(thesisish([...a.signals.strong, ...a.signals.weak, ...a.signals.moderate]), 0, `${a.id} has no thesis signals`);
    } else {
      assert.ok(thesisish(a.signals.strong) >= 1 && thesisish(a.signals.weak) >= 1, `${a.id} has thesis signals, strong and weak`);
    }
    assert.equal(thesisish(a.signals.moderate), 0, `${a.id}: the thesis never added moderate signals`);
    assert.ok(a.signals.moderate.length >= orig(a.id).moderate - 1, `${a.id} moderate list intact`);
  }
});

// ── Sustainability section, to the handoff (v3.75) ──

test('the sustainability section reads as a verdict, scales and six tallied principles', async () => {
  const { JSDOM } = await import('jsdom');
  const React = (await import('react')).default;
  const server = await import('react-dom/server');
  const App = await import('./.build/app.bundle.mjs');
  const thesis = {
    present: true, summary: 'Structurally central, framed as infrastructure rather than identity.',
    progress: 'moderate', voice: 'quiet',
    verdict: { label: 'Quiet progress', meaning: 'Progress under way and largely untold.' },
    tenets: Object.fromEntries(THESIS_TENETS.map((t, i) => [t.id, { level: i < 2 ? 'surfacing' : 'buried', reason: `Reason for ${t.name}.` }])),
  };
  const html = server.renderToStaticMarkup(React.createElement(App.ThesisPanel, { thesis }));
  const doc = new JSDOM(html).window.document;

  const verdict = doc.querySelector('.dc-panel-dark.dc-verdict');
  assert.ok(verdict, 'the verdict sits on the dark panel');
  assert.ok(verdict.textContent.includes('Quiet progress'));
  assert.equal(verdict.querySelectorAll('.dc-scales .seg').length, 2, 'progress and voice as scales');
  assert.equal(verdict.querySelectorAll('.dc-scales .seg i.on').length, 3, 'moderate is 2 of 3, quiet is 1 of 3');

  const tally = doc.querySelector('.dc-principles-tally');
  assert.ok(tally.textContent.includes('2') && tally.textContent.includes('surfacing'));
  assert.ok(tally.textContent.includes('4') && tally.textContent.includes('buried'));
  assert.equal(doc.querySelectorAll('.dc-principles-strip i').length, 6, 'one mark per principle');
  assert.equal(doc.querySelectorAll('li.dc-principle').length, 6);
  // the status is written, never colour alone
  assert.ok([...doc.querySelectorAll('.dc-status-chip')].every(c => c.textContent.trim().length > 3));
});
