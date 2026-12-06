// Assessment quality record (v4.19.0, rules v4.26.0): Adequate by default;
// Thin only for blank sources AND moving too quickly, or nothing opened.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as q from '../src/lib/assessmentQuality.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const tracker = readFileSync(new URL('../src/lib/qualityTracker.js', import.meta.url), 'utf8');
const supa = readFileSync(new URL('../src/lib/supabase.js', import.meta.url), 'utf8');
const MIN = 60000;

const OBS = 'The homepage leads with the product, not the purpose. The careers page contradicts the values page on flexible working.';
const fullInputs = () => ({
  website: { status: 'complete', content: 'Model analysis of the website.', observations: OBS, autoAssessContent: 'x', seoAssessment: 'x', pagesReviewed: 'x', websiteContent: 'x', perplexityContent: 'x', grokContent: 'x' },
  social: { status: 'complete', content: 'Model analysis of social.', observations: OBS, socialHealthCheck: 'x', linkedinAuto: 'x', xAuto: 'x', glassdoorAuto: 'x', campaignAuto: 'x', wipoContent: 'x', perplexityContent: 'x', grokContent: 'x' },
  aiReputation: { status: 'complete', content: 'Model synthesis.', observations: OBS, claudeManual: 'x', chatgptManual: 'x', geminiManual: 'x', perplexityManual: 'x', copilotManual: 'x', grokManual: 'x', wikipediaContent: 'x', redditAnswersContent: 'x', trustpilotContent: 'x', searchSnapshotContent: 'x', googleNewsContent: 'x' },
  earnedMedia: { status: 'complete', content: 'Model analysis of coverage.', observations: OBS, autoAssessContent: 'x', coveragePaste: 'x', grokContent: 'x' },
});

function record({ minutes = { website: 16, social: 13, aiReputation: 16, earnedMedia: 11 }, opened = true, edited = false, autoPerStep = 2 } = {}) {
  const rec = q.newQualityRecord({ name: 'Sam Assessor' });
  q.QUALITY_STEPS.forEach(s => {
    q.addActiveTime(rec, s.id, minutes[s.id] * MIN, 'Sam Assessor');
    for (let i = 0; i < autoPerStep; i++) q.noteField(rec, s.id, `${s.id}-${i}`, { label: `${s.label} field ${i + 1}`, auto: true, opened, edited: edited && i === 0 });
  });
  return rec;
}

const blankSources = (inputs) => {
  ['seoAssessment', 'pagesReviewed', 'websiteContent', 'perplexityContent', 'grokContent'].forEach(k => { inputs.website[k] = ''; });
  ['glassdoorAuto', 'campaignAuto', 'wipoContent', 'perplexityContent', 'grokContent', 'xAuto'].forEach(k => { inputs.social[k] = ''; });
  ['trustpilotContent', 'googleNewsContent', 'redditAnswersContent', 'searchSnapshotContent', 'wikipediaContent'].forEach(k => { inputs.aiReputation[k] = ''; });
  inputs.earnedMedia.coveragePaste = ''; inputs.earnedMedia.grokContent = '';
  return inputs;
};

test('older assessments are not recorded, not judged', () => {
  const j = q.judgeQuality(null, fullInputs());
  assert.equal(j.label, 'unrecorded');
  assert.equal(q.QUALITY_LABELS.unrecorded.name, 'Not recorded');
});

test('v4.26.0: opening, filling sources and taking the shorter time is Thorough, with no corrections', () => {
  assert.deepEqual(q.QUALITY_STEPS.map(s => s.min), [15, 12, 15, 10]);
  const j = q.judgeQuality(record(), fullInputs());
  assert.equal(j.label, 'thorough', j.reasons.join(' '));
  assert.equal(j.totalMinutes, 56);
  assert.ok(j.reasons.every(r => /[.]$/.test(r)), 'reasons are sentences');
  assert.ok(!j.reasons.join(' ').match(/correct/i), 'corrections are not asked for');
});

test('Adequate is the default: a good assessment that misses one Thorough test', () => {
  const short = record({ minutes: { website: 16, social: 13, aiReputation: 16, earnedMedia: 6 } });
  const j = q.judgeQuality(short, fullInputs());
  assert.equal(j.label, 'adequate');
  assert.match(j.reasons.join(' '), /Earned media under its minimum time/);
  // Auto-filled content mostly unopened, but some opened and time taken: Adequate, never Thin.
  const rec = record();
  q.QUALITY_STEPS.forEach(s => [2, 3].forEach(i => q.noteField(rec, s.id, `${s.id}-${i}`, { label: 'x', auto: true, opened: false, edited: false })));
  const half = q.judgeQuality(rec, fullInputs());
  assert.equal(half.label, 'adequate');
  assert.match(half.reasons.join(' '), /8 of 16 auto-filled fields opened/);
});

test('Thin: optional sources left blank AND moving too quickly, never one alone', () => {
  const fast = { website: 4, social: 3, aiReputation: 5, earnedMedia: 2 };
  const thin = q.judgeQuality(record({ minutes: fast }), blankSources(fullInputs()));
  assert.equal(thin.label, 'thin');
  assert.match(thin.reasons.join(' '), /sources were filled in; blank:/);
  assert.match(thin.reasons.join(' '), /14 minutes of active time, under the 20/);
  // Quick, but the sources are in: not Thin.
  assert.notEqual(q.judgeQuality(record({ minutes: fast }), fullInputs()).label, 'thin');
  // Sources blank, but time taken: not Thin.
  assert.notEqual(q.judgeQuality(record(), blankSources(fullInputs())).label, 'thin');
});

test('Thin: none of the auto-filled content opened at completion', () => {
  const j = q.judgeQuality(record({ opened: false }), fullInputs());
  assert.equal(j.label, 'thin');
  assert.match(j.reasons[0], /None of the 8 auto-filled fields were opened to check\./);
  // One opened is enough to avoid this flag.
  const rec = record({ opened: false });
  q.noteField(rec, 'website', 'website-0', { label: 'x', auto: true, opened: true });
  assert.notEqual(q.judgeQuality(rec, fullInputs()).label, 'thin');
});

test('one step under half its minimum counts as moving too quickly', () => {
  const rec = record({ minutes: { website: 30, social: 30, aiReputation: 5, earnedMedia: 30 } });
  const j = q.judgeQuality(rec, blankSources(fullInputs()));
  assert.equal(j.label, 'thin');
  assert.match(j.reasons.join(' '), /AI reputation took 5 minutes, under half its 15-minute minimum/);
});

test('own observations: two sentences, not the model\'s words', () => {
  assert.equal(q.ownObservations({ observations: 'Looks fine.' }).reason, 'short');
  const model = 'The brand leads with a clear purpose statement and backs it with three named client results on the homepage.';
  assert.equal(q.ownObservations({ content: model, observations: `${model} It also leads with a clear purpose statement and backs it with named results.` }).reason, 'copied');
  assert.equal(q.ownObservations({ content: model, observations: OBS }).ok, true);
  const inputs = fullInputs();
  inputs.social.observations = '';
  const j = q.judgeQuality(record(), inputs);
  assert.equal(j.label, 'adequate');
  assert.match(j.reasons.join(' '), /own observations missing or too close to the model's on Social/);
});

test('sources: 80% or more for Thorough', () => {
  const inputs = fullInputs();
  ['trustpilotContent', 'googleNewsContent', 'redditAnswersContent', 'searchSnapshotContent', 'wikipediaContent', 'geminiManual'].forEach(k => { inputs.aiReputation[k] = ''; });
  const j = q.judgeQuality(record(), inputs);
  assert.equal(j.label, 'adequate');
  assert.match(j.reasons.join(' '), /20 of 27 sources in/);
  // No social presence declared: fewer sources and a lower minimum.
  const ns = fullInputs();
  ns.social = { ...ns.social, noSocialPresence: true, noSocialNote: 'No accounts found on any network.' };
  const s = q.stepSummary(record(), q.QUALITY_STEPS[1], ns);
  assert.equal(s.min, q.NO_SOCIAL_MIN);
  assert.deepEqual([s.sources.have, s.sources.total], [2, 2]);
});

test('work started before the record existed is judged Adequate', () => {
  const rec = q.newQualityRecord({ name: 'Sam', partial: true });
  const j = q.judgeQuality(rec, fullInputs());
  assert.equal(j.label, 'adequate');
  assert.match(j.reasons[0], /part way through/);
});

test('contributors are listed by time', () => {
  const rec = record();
  q.addActiveTime(rec, 'social', 12 * MIN, 'Alex Helper');
  const j = q.judgeQuality(rec, fullInputs());
  assert.equal(j.contributors[0].name, 'Sam Assessor');
  assert.deepEqual(j.contributors[1], { name: 'Alex Helper', minutes: 12 });
  assert.equal(rec.assessor, 'Sam Assessor', 'the first to work on it is the assessor');
});

test('the live checklist shows what was done, not the judgement', () => {
  const rec = record({ minutes: { website: 12, social: 0, aiReputation: 0, earnedMedia: 0 }, opened: false, edited: false });
  const items = q.stepChecklist(rec, 'website', fullInputs());
  assert.deepEqual(items.map(i => i.id), ['time', 'opened', 'own', 'sources']);
  assert.equal(items[0].detail, '12 of 15 minutes');
  assert.equal(items[0].done, false);
  assert.equal(items[1].detail, '0 of 2 opened');
  assert.ok(!items.some(i => /Thin|Thorough|Adequate/.test(`${i.label} ${i.detail}`)));
});

test('admin review: Thin waits for review, resolved stays resolved, more work after reopens it', () => {
  const fast = { website: 10, social: 8, aiReputation: 12, earnedMedia: 5 };
  const rec = record({ minutes: fast, opened: false, edited: false });
  assert.equal(q.needsReview(rec, fullInputs()), true);
  rec.review = { by: 'Admin', at: new Date(Date.now() + 1000).toISOString(), note: 'Spoke to Sam.' };
  assert.equal(q.needsReview(rec, fullInputs()), false);
  rec.updatedAt = new Date(Date.now() + 5000).toISOString();
  assert.equal(q.needsReview(rec, fullInputs()), true);
  // Work that lifts it out of Thin takes it off the list.
  const lifted = record();
  assert.equal(q.needsReview(lifted, fullInputs()), false);
});

test('the client sees the name and date only', () => {
  assert.deepEqual(q.clientAssessedBy(record(), null, '2026-11-04'), { name: 'Sam Assessor', date: '2026-11-04' });
  assert.equal(q.clientAssessedBy(null, null), null);
  assert.ok(app.includes("assessedBy: assessedBy?.name ? { name: String(assessedBy.name), date: assessedBy.date || null } : null,"));
  assert.ok(app.includes('`Assessed by ${payload.assessedBy.name}, Antenna Group'));
  // The payload builder never reads the judgement.
  const payloadFn = app.slice(app.indexOf('function makeClientPayload('), app.indexOf('function ClientLinkModal('));
  assert.ok(!/judgeQuality|quality\.|QUALITY_LABELS/.test(payloadFn));
});

test('wiring: tracker on the four steps, record saved with its judgement, block on the report, admin and saved list', () => {
  assert.ok(app.includes("const QUALITY_STEP_BY_PAGE = { 2: 'website', 3: 'social', 4: 'aiReputation', 5: 'earnedMedia' };"));
  assert.ok(app.includes('<div data-quality-step={qualityStepId || undefined}>'));
  assert.ok(app.includes('{quality?.stepId && <QualityStepBox store={quality.store} stepId={quality.stepId} />}'));
  assert.ok(app.includes("assessmentsToSave.quality = { ...quality, judgement: { label: judgeQuality(quality, assessments).label, at: new Date().toISOString() } };"));
  assert.ok(app.includes('<AssessmentRecordBlock record={assessments.quality || null} assessments={assessments}'));
  assert.ok(app.includes('<AssessmentQualityAdmin currentUser={currentUser}'));
  assert.ok(app.includes('<option value="thin">Thin only</option>'));
  assert.ok(!app.includes('Nothing here needed correcting'), 'v4.26.0: no longer asked');
  // No hard stop: nothing in the steps or the report checks the label to block.
  assert.ok(!/label === 'thin'[^\n]*(disabled|return false|canProceed)/.test(app));
  // Active time: two minutes of focus, input, click, key or scroll.
  assert.equal(q.ACTIVE_WINDOW_MS, 120000);
  ['focusin', 'input', 'pointerdown', 'keydown', 'scroll'].forEach(ev => assert.ok(tracker.includes(`'${ev}'`), ev));
  assert.ok(tracker.includes('setTimeout(flush, 0);'), 'the record is not written into an assessment that replaced it');
  // Review is written into the JSON, no new column.
  assert.ok(supa.includes("assessments.quality = { ...(assessments.quality || {}), review };"));
});

test('auto-filled markers match the app\'s own prefixes', async () => {
  const { MEASURED_PREFIX } = await import('../src/lib/searchEvidence.js');
  const { VERIFIED_PREFIX } = await import('../src/lib/wikipediaCheck.js');
  assert.ok(q.isAutoText(`${MEASURED_PREFIX} ...]`));
  assert.ok(q.isAutoText(`${VERIFIED_PREFIX} ...]`));
  assert.ok(q.isAutoText('[Scraped from https://x.com during the teaser]'));
  assert.ok(!q.isAutoText('My own notes'));
});
