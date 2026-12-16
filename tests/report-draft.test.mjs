// v5.8.0: the report draft, a nine-page synthesized client report in the
// Antenna magazine template, written from the finished full assessment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { draftPrompt, normalizeDraft, draftHtml, radarSvg, DRAFT_PAGES } from '../src/lib/reportDraft.js';
import { ATTRIBUTES } from '../src/data/rubric.js';

const scores = Object.fromEntries(ATTRIBUTES.map((a, i) => [a.id, { score: 40 + i * 4, findings: `FINDING_${a.id}`, actions: `ACTION_${a.id}` }]));
const input = {
  brandName: 'Acme <Heat>', websiteUrl: 'https://acme.com', overall: 57, stage: 'Differentiating', scores,
  lenses: [{ name: 'Reputation', score: 54 }, { name: 'Trust', score: 61 }, { name: 'Relevance', score: 49 }, { name: 'Authenticity', score: 63 }],
  benchmark: { avg: 48, label: 'Sector average', count: 22 }, headline: 'REPORT_HEADLINE', conclusion: 'REPORT_CONCLUSION',
  readouts: { website: 'WEBSITE_READOUT' }, outsideText: 'OUTSIDE_TEXT',
  outsideIn: { readiness: { score: 68, crawlers: [], items: [{ label: 'READY_ITEM', status: 'fail', detail: 'd' }] } },
  recommendations: [{ title: 'REC_TITLE', description: 'REC_DESC', impact: 'REC_IMPACT' }],
};

test('the prompt carries the whole assessment and asks for a fixed shape', () => {
  const p = draftPrompt(input);
  ['REPORT_HEADLINE', 'REPORT_CONCLUSION', 'FINDING_AWAKE', 'ACTION_COGENT', 'WEBSITE_READOUT', 'OUTSIDE_TEXT', 'REC_TITLE', 'Sector average 48'].forEach(x => assert.ok(p.includes(x), x));
  assert.match(p, /No em dashes or en dashes/);
  assert.match(p, /Exactly 3 strengths, 3 priorities, 4 recommendations, 3 roadmap phases \(near term, mid term, longer term, in that order\), 4 stories and 3 starters/);
  assert.match(p, /the client's leadership team/);
  assert.match(p, /Do not state or imply any timing/);
});

test('the draft is clipped to its slots, and falls back to the report when Claude gives nothing', () => {
  const long = 'word '.repeat(300);
  const d = normalizeDraft(JSON.stringify({ headline: long, summary: 'A — dash.', attributes: { AWAKE: long }, recommendations: [{ title: 'Fix search', attributes: ['cogent', 'Nonsense'], text: 'Do it.' }] }), input);
  assert.ok(d.headline.length <= 133);
  assert.ok(!/[—–]/.test(d.summary));
  assert.ok(d.attributes.AWAKE.drives.length <= 283);
  assert.deepEqual(d.recommendations[0].attributes, ['Cogent']);
  const empty = normalizeDraft('not json', input);
  assert.equal(empty.headline, 'REPORT_HEADLINE');
  assert.equal(empty.attributes.COGENT.drives, 'FINDING_COGENT');
  assert.equal(empty.strengths.length, 3);
  assert.equal(empty.priorities.length, 3);
  assert.equal(empty.recommendations[0].title, 'REC_TITLE');
});

test('the document: nine Letter pages (more with the data), escaped, editable, no red, its assets shipped', () => {
  const html = draftHtml({ input, draft: normalizeDraft('{}', input), origin: 'https://compass.test', assessor: 'An Assessor', date: new Date('2026-12-15') });
  assert.equal((html.match(/<section class="pg"/g) || []).length, DRAFT_PAGES);
  assert.equal(DRAFT_PAGES, 9);
  assert.ok(html.includes('Acme &lt;Heat&gt;') && !html.includes('Acme <Heat>'));
  assert.match(html, /@page\{size:8\.5in 11in;margin:0\}/);
  assert.ok((html.match(/contenteditable="true"/g) || []).length > 20);
  assert.ok(!html.includes('READY_ITEM'), 'the view from outside is held back for now');
  assert.ok(html.includes('We can work right across the marketing mix'));
  assert.ok(html.includes('How you show up means something.'));
  assert.ok(html.includes('Prepared for Acme &lt;Heat&gt; by An Assessor'));
  assert.ok(!/C23B22|D9442A|#E53935|#FF0000/i.test(html), 'no red');
  assert.ok(!/[—–]/.test(html));
  for (const f of [...html.matchAll(/https:\/\/compass\.test\/report-draft\/([\w.-]+)/g)].map(m => m[1])) {
    assert.ok(existsSync(new URL(`../public/report-draft/${f}`, import.meta.url)), f);
  }
});

test('the radar draws all eight attributes', () => {
  const svg = radarSvg(scores, { dark: false });
  ATTRIBUTES.forEach(a => assert.ok(svg.includes(`>${a.name}</tspan>`), a.name));
  assert.equal((svg.match(/<circle /g) || []).length, 8);
});

test('the report page offers the draft next to the Word document', () => {
  const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('data-field="report-draft"'));
  assert.ok(app.includes("const win = window.open('', '_blank');"), 'the tab opens on the click');
  assert.ok(app.includes('draftHtml({ input, draft: version.draft, version: version.v, origin: window.location.origin'));
});

test('v5.8.1: the more useful fields, with fallbacks so every page still fills', () => {
  const d = normalizeDraft(JSON.stringify({
    attributes: { AWAKE: { drives: 'DRIVES', move: 'MOVE' }, AWARE: 'A plain string still works.' },
    strengths: [{ title: 'S', text: 'T', soWhat: 'SO_WHAT' }],
    opportunity: 'THE_OPPORTUNITY', implications: ['I1', 'I2', 'I3', 'I4'],
    recommendations: [{ title: 'R', text: 'T', firstStep: 'FIRST_STEP', attributes: ['Aware'] }],
    roadmap: [{ when: 'First 30 days', title: 'One', text: 'x' }],
  }), input);
  assert.deepEqual(d.attributes.AWAKE, { drives: 'DRIVES', move: 'MOVE' });
  assert.equal(d.attributes.AWARE.drives, 'A plain string still works.');
  assert.equal(d.attributes.COGENT.move, 'ACTION_COGENT', 'the report\'s action stands in');
  assert.equal(d.strengths[0].soWhat, 'SO_WHAT');
  assert.equal(d.implications.length, 3);
  assert.equal(d.recommendations[0].firstStep, 'FIRST_STEP');
  assert.equal(d.roadmap.length, 3, 'a short roadmap falls back to three phases');
  const html = draftHtml({ input, draft: d, origin: 'https://compass.test' });
  ['THE_OPPORTUNITY', 'SO_WHAT', 'FIRST_STEP', 'MOVE', 'What the scores mean', 'Strongest attribute', 'Biggest gap', 'A roadmap', 'Where we work'].forEach(x => assert.ok(html.includes(x), x));
  assert.match(html, /function balance\(\)/, 'the page balance runs in the draft');
  assert.ok(!/[—–]/.test(html));
});

test('v5.9.1: the waiting tab shows live progress so it never looks frozen', async () => {
  const { draftWaitingHtml, WAIT_STEPS } = await import('../src/lib/reportDraft.js');
  const html = draftWaitingHtml('https://compass.test');
  ['Newsreader', 'Hanken Grotesk', '#FBFAF7', 'id="clock"', 'id="fill"', 'id="list"', 'aria-live="polite"', 'clearInterval', 'Keep this tab open'].forEach(x => assert.ok(html.includes(x), x));
  assert.ok(WAIT_STEPS.every((s, i) => i === 0 || s[0] > WAIT_STEPS[i - 1][0]), 'stages in order');
  assert.ok(!/[—–]/.test(html));
  const app = (await import('node:fs')).readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.ok(app.includes('win.document.write(draftWaitingHtml(window.location.origin));'));
});

test('v5.9.2: client voice, near/mid/longer term, story ideas, coherence and the how-we-work cycle', async () => {
  const m = await import('../src/lib/reportDraft.js');
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const input = { brandName: 'Acme', websiteUrl: 'https://acme.com', overall: 57, lenses: [{ name: 'Trust', score: 60 }], scores: Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])),
    audienceIdeas: [{ title: 'IDEA_A', format: 'Guide', channel: 'Web', why: 'WHY_A', questions: ['A real question?'] }, { title: 'IDEA_B', why: 'WHY_B', questions: [] }],
    eco: { opportunities: [{ idea: 'ECO_IDEA', truth: 'ECO_TRUTH', change: 'ECO_CHANGE' }] } };
  input.scores.campaignCoherence = { level: 2, verdict: 'COHERENCE_VERDICT', toNextLevel: 'COHERENCE_NEXT' };
  // Timings are never kept: the horizons replace them, and a timed roadmap falls back.
  const timed = m.normalizeDraft(JSON.stringify({ roadmap: [{ when: 'First 30 days', title: 'A', text: 'Within 30 days, fix it' }, { when: 'x', title: 'B', text: 'b' }, { when: 'y', title: 'C', text: 'c' }], nextSteps: 'In the first 90 days we validate this read.' }), input);
  assert.deepEqual(timed.roadmap.map(r => r.when), m.HORIZONS);
  assert.ok(!/\d+\s*days/i.test(JSON.stringify(timed.roadmap)) && !/90 days/.test(timed.nextSteps));
  const ok = m.normalizeDraft(JSON.stringify({ roadmap: [{ when: 'Soon', title: 'A', text: 'Validate this read and rescore the Compass' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }] }), input);
  assert.deepEqual(ok.roadmap.map(r => r.when), ['Near term', 'Mid term', 'Longer term']);
  assert.equal(ok.roadmap[0].text, 'Validate this assessment and reassess with the Compass');
  // Story ideas fall back to the audience ideas and the earned creative starters.
  assert.deepEqual(ok.stories.map(x => x.title), ['IDEA_A', 'IDEA_B']);
  assert.equal(ok.starters[0].idea, 'ECO_IDEA');
  const html = m.draftHtml({ input, draft: ok });
  assert.equal((html.match(/<section class="pg"/g) || []).length, 9);
  ['Stories worth telling.', 'IDEA_A', '“A real question?”', 'ECO_IDEA', 'ECO_TRUTH', 'COHERENCE_VERDICT', 'COHERENCE_NEXT', 'How joined-up your marketing is', 'Our eight attributes inform these four foundations', 'Your<br>team', 'Iterative, modular and scalable', 'We usually start here, but we plug in wherever you need us', 'texture-ember.jpg', 'Messaging', 'Brand identity', 'One plan that orchestrates every channel', 'Near, mid and longer term'].forEach(x => assert.ok(html.includes(x), x));
  assert.equal(m.HOW_WE_WORK.length, 6);
  assert.ok(!html.includes('bdi.style.zoom'), 'pages scale with a transform, never zoom');
  assert.ok(!/\d+\s*(days|weeks|months)/i.test(html.replace(/twelve months/g, '')), 'no implementation timings');
});

test('v5.9.5: the back page invites a conversation, and its QR code opens the contact page', async () => {
  const m = await import('../src/lib/reportDraft.js');
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const input = { brandName: 'Acme', overall: 57, scores: Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])) };
  const html = m.draftHtml({ input, draft: m.normalizeDraft('{}', input), origin: 'https://compass.test' });
  ['Let\'s talk about your score.', 'Acme scored 57 out of 100', 'what it would take to improve your score and move into Leading', 'qr-lets-chat.png', 'https://www.antennagroup.com/lets-chat', 'Scan to book a conversation'].forEach(x => assert.ok(html.includes(x), x));
  assert.ok(!html.includes('qr-compass.png'));
  assert.ok(existsSync(new URL('../public/report-draft/qr-lets-chat.png', import.meta.url)));
});

test('v5.9.6: nothing absolute, a contact email on the back page, HOWL ideas as thought starters', async () => {
  const m = await import('../src/lib/reportDraft.js');
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const input = { brandName: 'Acme', overall: 57, scores: Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])), eco: { opportunities: [{ idea: 'ECO', truth: 't', change: 'c' }] } };
  assert.match(m.draftPrompt(input), /Avoid absolute judgements/);
  assert.equal(m.clientVoice('Rival A and Rival B register zero.'), 'Rival A and Rival B barely register.');
  assert.equal(m.clientVoice('It gets zero mentions.'), 'It gets few mentions.');
  assert.equal(m.clientVoice('Share is zero percent.'), 'Share is zero percent.', 'a figure stays a figure');
  const d = m.normalizeDraft(JSON.stringify({ outside: 'Two rivals register zero in AI answers.' }), input);
  assert.equal(d.outside, 'Two rivals barely register in AI answers.');
  const html = m.draftHtml({ input, draft: d });
  assert.ok(html.includes(`mailto:${m.DEFAULT_CONTACT}`) && !html.includes('Add contact details here'));
  assert.ok(m.draftHtml({ input, draft: d, contact: 'someone@example.com' }).includes('mailto:someone@example.com'));
  ['HOWL by Antenna · Thought starters', 'Thought starters: early ideas to explore together, not finished campaigns.'].forEach(x => assert.ok(html.includes(x), x));
  assert.ok(!html.includes('HOWL by Antenna · Earned creative'));
});

test('v5.10.0: AI, website and sustainability pages appear with their data, and competitors are compared', async () => {
  const m = await import('../src/lib/reportDraft.js');
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const { DIMENSIONS } = await import('../src/lib/copyAudit.js');
  const base = { brandName: 'Acme Heat', overall: 57, scores: Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])) };
  // Without the data, the report stays at ten pages.
  const plain = m.draftHtml({ input: base, draft: m.normalizeDraft('{}', base) });
  assert.equal((plain.match(/<section class="pg"/g) || []).length, 9);
  const input = { ...base,
    aiAnswers: { chatgpt: 'Acme Heat is a residential solar installer based in Ohio.', claude: 'Acme Heat makes industrial heat pumps.' },
    copyAudit: { overall: 6, scores: DIMENSIONS.map(d => ({ id: d.id, label: d.label, score: 6 })), strongest: ['writing'], weakest: [], centralProposition: 'PROPOSITION_TODAY', propositionVerdict: 'VERDICT', copy: [{ kind: 'homepage', original: 'OLD_LINE', proposed: 'NEW_LINE', why: 'w' }], recommendations: [{ title: 'START_HERE', detail: 'd' }], competitors: [{ name: 'Rival Co', positioning: 'RIVAL_POSITIONING', contrast: 'c' }] },
    sustainability: { present: true, summary: 's', progress: 'strong', voice: 'quiet', verdict: { label: 'Hidden progress', meaning: 'MEANING' }, tenets: { engine: { level: 'buried', reason: 'TENET_REASON' } } },
    outsideIn: { shareOfSearch: { measurable: true, brands: [{ term: 'Acme Heat', share: 40 }, { term: 'Rival Co', share: 60 }] }, category: { entities: [{ id: 'brand', name: 'Acme Heat' }, { id: 'p0', name: 'Rival Co.' }], share: { brand: { pct: 20 }, p0: { pct: 30 } } }, greenClaims: { counts: { high: 1, medium: 0, low: 0 }, claims: [{ risk: 'high', quote: 'GREENEST_CLAIM', why: 'w', fix: 'SAFER' }] } } };
  input.reddit = 'Some threads on r/HVAC.';
  const d = m.normalizeDraft(JSON.stringify({ aiSynthesis: 'ENGINES_SYNTHESIS', aiViews: [{ engine: 'ChatGPT', concludes: 'CHATGPT_CONCLUSION' }, { engine: 'Claude', concludes: 'CLAUDE_CONCLUSION' }, { engine: 'Grok', concludes: 'No answer was given.' }], reddit: { summary: 'REDDIT_SUMMARY', tone: 'quiet' } }), input);
  assert.deepEqual(d.aiViews.map(v => [v.engine, v.concludes]), [['ChatGPT', 'CHATGPT_CONCLUSION'], ['Claude', 'CLAUDE_CONCLUSION']], 'engines without answers are dropped');
  assert.deepEqual(d.reddit, { summary: 'REDDIT_SUMMARY', tone: 'quiet' });
  assert.equal(m.normalizeDraft(JSON.stringify({ reddit: { summary: 'x', tone: 'quiet' } }), { ...input, reddit: '' }).reddit, null, 'no Reddit read, no Reddit panel');
  input.copyAudit.positioning = { territory: 'TERRITORY', valueProposition: 'SHARPER_PROPOSITION', messages: ['KEY_MESSAGE'], proofPoints: ['PROOF_POINT'] };
  input.copyAudit.gaps = ['GAP_LINE'];
  input.copyAudit.recommendations = [{ title: 'LOW_REC', type: 'copy', impact: 'low', detail: 'd' }, { title: 'HIGH_REC', type: 'strategic', impact: 'high', detail: 'HIGH_DETAIL' }];
  // Rows from every source merge by name, brand first.
  const rows = m.compareRows(input);
  assert.deepEqual(rows.map(r => [r.name, r.search, r.ai, !!r.positioning]), [['Acme Heat', 40, 20, true], ['Rival Co', 60, 30, true]]);
  const html = m.draftHtml({ input, draft: d });
  assert.equal((html.match(/<section class="pg"/g) || []).length, 13);
  ['What AI says about you.', 'What the engines conclude', 'ENGINES_SYNTHESIS', 'CHATGPT_CONCLUSION', 'What Reddit says', 'REDDIT_SUMMARY', 'Little discussion', 'What your website says about you.', 'PROPOSITION_TODAY', 'SHARPER_PROPOSITION', 'KEY_MESSAGE', 'PROOF_POINT', 'How to make your website work harder.', 'HIGH_DETAIL', 'NEW_LINE', 'GAP_LINE', 'How you tell your sustainability story.', 'MEANING', 'TENET_REASON', 'GREENEST_CLAIM', 'SAFER', '13 pages', 'Page 12'].forEach(x => assert.ok(html.includes(x), x));
  assert.ok(html.indexOf('HIGH_REC') < html.indexOf('LOW_REC'), 'recommendations by impact');
  assert.ok(!html.includes('How you show up beyond your own channels.'), 'the view from outside is held back');
  // The tiles the new pages cover are not repeated on page 6.
  const tile = (k) => html.includes(`${k}</span><div style="display:flex;align-items:baseline`);
  assert.ok(!tile('Website copy audit') && !tile('Green claims risk') && !tile('Share of search') && !tile('Category visibility'));
});

test('v5.10.3: the cover carries the two award recognitions; the engine grid is a teal heatmap', async () => {
  const m = await import('../src/lib/reportDraft.js');
  const { ATTRIBUTES } = await import('../src/data/rubric.js');
  const { convergenceFrom, QUERY_POINTS } = await import('../src/lib/aiConvergence.js');
  const sc = (b) => Object.fromEntries(QUERY_POINTS.map(p => [p.id, b]));
  const input = { brandName: 'Acme', overall: 57, scores: Object.fromEntries(ATTRIBUTES.map(a => [a.id, { score: 50 }])), convergence: convergenceFrom({ engines: { claude: { scores: sc(7) }, chatgpt: { scores: sc(3) } } }) };
  const html = m.draftHtml({ input, draft: m.normalizeDraft('{}', input), origin: 'https://compass.test' });
  ['Winner: RGD Social Good Branding Awards', 'Recognized by the World Brand Design Society', 'award-rgd.png', 'award-wbds.png', 'class="hm"', 'Overall', 'fonts.googleapis.com/css2?family=Inter'].forEach(x => assert.ok(html.includes(x), x));
  m.AWARDS.forEach(([, f]) => assert.ok(existsSync(new URL(`../public/report-draft/${f}`, import.meta.url)), f));
});

test('v5.10.4: the engine grid uses the red ramp, square and without outlines', async () => {
  const src = readFileSync(new URL('../src/lib/reportDraft.js', import.meta.url), 'utf8');
  assert.ok(src.includes("const RAMP = ['#FBE4E2', '#F6BDB8', '#F08F87', '#EC6258', '#E83B30'];"));
  const css = src.slice(src.indexOf('.hm{'), src.indexOf('.hm-k{'));
  assert.ok(!/border-radius|outline/.test(css), 'square cells, no outlines');
  assert.ok(!src.includes('#1C4645'), 'no teal');
});
