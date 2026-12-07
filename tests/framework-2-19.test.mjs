// Framework 2.19 (v4.29.0): Credibility and Reputation fold into one
// Reputation lens, Relevance joins, and the AI engines are asked about
// reputation and relevance. Saved work keeps the legacy set until rescored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as rubric from '../src/data/rubric.js';
import * as ac from '../src/lib/aiConvergence.js';

const sc = Object.fromEntries(rubric.ATTRIBUTES.map((a, i) => [a.id, { score: 40 + i * 5 }]));

test('the new lenses: Reputation, Trust and Relevance, each weighted to 100', () => {
  assert.equal(rubric.FRAMEWORK_VERSION, '2.19');
  assert.deepEqual(rubric.TRUST_LENSES.map(l => l.id), ['reputation', 'trust', 'relevance']);
  rubric.TRUST_LENSES.forEach(l => assert.equal(Object.values(l.weights).reduce((a, b) => a + b, 0), 100, l.id));
  assert.deepEqual(rubric.TRUST_LENSES.find(l => l.id === 'relevance').weights, { AWARE: 25, AWAKE: 20, VISIONARY: 15, SENTIENT: 15, COGENT: 15, ATTENTIVE: 10 });
  assert.deepEqual(rubric.TRUST_LENSES.find(l => l.id === 'reputation').weights, { INTENTIONAL: 25, REFLECTIVE: 20, AWAKE: 15, VISIONARY: 15, COGENT: 10, AWARE: 10, ATTENTIVE: 5 });
});

test('v5.4.1: every report and saved teaser shows reputation, trust, relevance and authenticity', () => {
  const ids = (s) => rubric.computeTrustLenses(s).rows.map(r => r.id);
  assert.deepEqual(ids({ ...sc, frameworkVersion: '2.18' }), ['reputation', 'trust', 'relevance']);
  assert.deepEqual(ids(sc), ['reputation', 'trust', 'relevance']);
  assert.deepEqual(rubric.lensListFor().map(([k]) => k), ['reputation', 'trust', 'relevance', 'authenticity']);
  assert.equal(rubric.lensHeadingFor(), 'Trust, reputation, relevance and authenticity');
  // A teaser saved before 2.19 is recalculated from its attribute scores.
  const old = { lensScores: { credibility: 60, trust: 55, reputation: 50, authenticity: 58 }, scores: { ...sc, trustFindings: [{ text: 'x', tags: ['credibility'], supports: true }] } };
  const now = rubric.lensScoresFor(old);
  assert.deepEqual(Object.keys(now), ['reputation', 'trust', 'relevance', 'authenticity']);
  const fresh = rubric.computeTrustLenses(sc, [], { frameworkVersion: '2.19' });
  assert.equal(now.relevance, fresh.rows.find(r => r.id === 'relevance').score);
  assert.equal(rubric.computeTrustLenses(sc, old.scores.trustFindings).rows.find(r => r.id === 'reputation').findingsCount, 1, 'a credibility finding counts for reputation');
  // Without attribute scores, credibility folds into reputation.
  assert.deepEqual(rubric.lensScoresFor({ lensScores: { credibility: 60, trust: 55, reputation: 50, authenticity: 58 } }), { reputation: 55, trust: 55, relevance: null, authenticity: 58 });
});

test('AI engines: reputation and relevance questions; saved credibility answers still read', () => {
  assert.deepEqual(ac.QUERY_POINTS.map(p => p.id), ['understanding', 'purpose', 'howTheyWork', 'personality', 'values', 'reputation', 'authenticity', 'relevance', 'findability']);
  const prompt = ac.engineScoringPrompt('Acme', [{ name: 'Claude', text: 'x' }]);
  assert.match(prompt, /8 Relevance/);
  assert.ok(!/"credibility":n/.test(prompt));
  const old = { engines: { claude: { scores: { credibility: 7, reputation: 6 } }, gemini: { scores: { credibility: 7 } }, grok: { scores: { credibility: 6 } } } };
  assert.ok(ac.convergenceFrom(old).points.some(p => p.id === 'credibility'), 'old scores keep their credibility row');
  const fresh = { engines: { claude: { scores: { relevance: 7 } }, gemini: { scores: { relevance: 7 } }, grok: { scores: { relevance: 6 } } } };
  const r = ac.convergenceFrom(fresh).points.find(p => p.id === 'relevance');
  assert.equal(r.spread, 1);
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /8\. Relevance\nDoes this brand tell the stories its audiences are looking for\?/);
  assert.ok(!/8\. Credibility\n/.test(app));
});

test('v5.0.0: the site is read automatically; pasted pages and the SEO guess are gone', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /data-field="ws-read-site"/);
  assert.ok(!app.includes('id="ws-pages"'), 'no Pages reviewed box');
  assert.ok(!app.includes('const runSeoAssessment'), 'no SEO guess');
  assert.ok(!app.includes("'Company profile & about section'"), 'one LinkedIn notes field');
});
