// The newsletter lead (v4.20.4): chosen for substance, then written up in
// full from its own sources and fact-checked sentence by sentence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nl from '../api/refresh-stay-conscious-newsletter.js';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const src = readFileSync(new URL('../api/refresh-stay-conscious-newsletter.js', import.meta.url), 'utf8');

const SRC = 'https://adimpact.example.com/data-center-ads';
const FACTS = [
  'Corporate involvement in data center development appeared in 30 percent of all political ads analyzed.',
  'Energy costs appeared in 27 percent of the ads.',
  'Environmental effects appeared in 24 percent of the ads.',
  'The analysis covered more than 4,000 ads that aired between January and October.',
  'Candidates of both parties used the issue, most often in state and local races.',
];
const PAGE = `Political ad tracking report. ${FACTS.join(' ')} ${'Further methodology text about how ads were coded and counted. '.repeat(20)}`;
const thin = {
  headline: 'Data Centers Have Become the Most Toxic Asset in Political Paid Media',
  category: 'Paid Media',
  insight: FACTS[0],
  whyItMatters: '',
  sources: [{ title: 'Data center ads', outlet: 'AdImpact', url: SRC }],
  checked: true,
};

test('the lead is the first story with substance, not a one-line story with no "why it matters"', () => {
  const full = { headline: 'B', category: 'Trust & Reputation', insight: 'One. Two.', whyItMatters: 'Why.', sources: [{ url: 'https://x.com/a' }] };
  const httpOnly = { ...full, headline: 'C', sources: [{ url: 'http://x.com/a' }] };
  assert.equal(nl.hasSubstance(thin), false);
  assert.equal(nl.hasSubstance(full), true);
  assert.equal(nl.hasSubstance(httpOnly), false, 'the reader issue shows https sources only');
  assert.equal(nl.pickLead([thin, full], []).headline, 'B');
  // Topic rotation still applies among stories with substance.
  const full2 = { ...full, headline: 'D', category: 'AI & Search' };
  assert.equal(nl.pickLead([thin, full, full2], ['trust & reputation']).headline, 'D');
  // With no story of substance, the old order holds.
  assert.equal(nl.pickLead([thin, httpOnly], []).headline, thin.headline);
});

const mock = ({ writeUp, verdictsFor }) => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (String(url) === SRC) return { ok: true, text: async () => `<html><body><p>${PAGE}</p></body></html>` };
    const body = JSON.parse(init.body || '{}');
    const prompt = body.messages?.[0]?.content || '';
    calls.push(prompt.includes('too short to lead the issue') ? 'write' : 'check');
    if (prompt.includes('too short to lead the issue')) return { ok: true, json: async () => ({ content: [{ type: 'text', text: JSON.stringify(writeUp) }] }) };
    return { ok: true, json: async () => ({ content: [{ type: 'text', text: JSON.stringify({ verdicts: verdictsFor(prompt).map((v, i) => ({ n: i + 1, ...v })) }) }] }) };
  };
  return { fetchImpl, calls };
};

test('a short lead is written up from its source and fact-checked like every story', async () => {
  const writeUp = {
    insight: `${FACTS[0]} ${FACTS[1]} ${FACTS[2]}\n\n${FACTS[3]} ${FACTS[4]} Ads also claimed data centers raise water bills by 900 percent.`,
    whyItMatters: 'Data centers now carry political baggage. Brands building or buying compute should expect their projects to show up in campaign messaging.',
  };
  const { fetchImpl, calls } = mock({
    writeUp,
    verdictsFor: () => [
      { verdict: 'supported', quote: FACTS[0] },   // headline
      ...FACTS.map(f => ({ verdict: 'supported', quote: f })),
      { verdict: 'supported', quote: 'Ads also claimed data centers raise water bills by 900 percent' },   // not on the page
      { verdict: 'opinion' }, { verdict: 'opinion' },
    ],
  });
  const out = await nl.writeUpLead(thin, { anthropicKey: 'k', fetchImpl });
  assert.deepEqual(calls, ['write', 'check']);
  assert.equal(out.report.outcome, 'written up');
  assert.equal(out.report.sentences, 5);
  assert.equal(out.item.insight, `${FACTS.slice(0, 3).join(' ')}\n\n${FACTS.slice(3).join(' ')}`, 'the unconfirmed sentence is removed; paragraphs stay');
  assert.match(out.item.whyItMatters, /political baggage/);
  assert.equal(out.item.writtenUp, true);
  assert.deepEqual(out.item.sources, thin.sources, 'the citation is kept');
  assert.equal(out.report.removed.length, 1);
});

test('a write-up the source does not bear out leaves the story as it was', async () => {
  const { fetchImpl } = mock({
    writeUp: { insight: `${FACTS[0]} Made up one. Made up two. Made up three.`, whyItMatters: 'A view.' },
    verdictsFor: () => [{ verdict: 'supported', quote: FACTS[0] }, { verdict: 'supported', quote: FACTS[0] }, { verdict: 'unsupported' }, { verdict: 'unsupported' }, { verdict: 'unsupported' }, { verdict: 'opinion' }],
  });
  const out = await nl.writeUpLead(thin, { anthropicKey: 'k', fetchImpl });
  assert.equal(out.item, thin);
  assert.equal(out.report.outcome, 'unchanged');
  assert.match(out.report.reason, /only 1 sentences? of the write-up were confirmed/);
  // No source, no key, no time: unchanged, never unchecked.
  assert.equal((await nl.writeUpLead({ ...thin, sources: [] }, { anthropicKey: 'k' })).report.reason, 'it has no source to write from');
  assert.equal((await nl.writeUpLead(thin, {})).report.reason, 'no API key');
  assert.equal((await nl.writeUpLead(thin, { anthropicKey: 'k', deadline: Date.now() - 1 })).report.reason, 'there was no time left');
});

test('the prompt asks for a full write-up from the pages only, in the house voice', () => {
  const p = nl.leadWriteUpPrompt(thin, [{ label: 'AdImpact', text: PAGE }]);
  assert.match(p, /HEADLINE \(keep it as it is\): Data Centers Have Become/);
  assert.match(p, /two paragraphs, five to eight sentences in all/);
  assert.match(p, /Every fact and figure must be on the source pages above/);
  assert.match(p, /no new facts or figures/);
  assert.ok(!/—|–/.test(p));
  assert.equal(nl.parseLeadWriteUp('{"insight":"A — B.","whyItMatters":"C."}').insight.includes('—'), false);
});

test('wiring: written up after the pick, reported to the reviewer', () => {
  assert.ok(src.includes("const leadWriteUp = await writeUpLead(pickedLead, { anthropicKey, deadline: Date.now() + 90000 });"));
  assert.ok(src.includes('lead: { headline: leadItem.headline, ...leadWriteUp.report, ...(leadRepeats ? { repeat:'), 'the report also flags a forced repeat (v5.2.1)');
  assert.ok(app.includes('Written up in full from its sources: ${check.lead.sentences} sentences confirmed by the fact check.'));
});

test('stories must be stories with a point for conscious marketing, not restated announcements', async () => {
  const { STAY_CONSCIOUS_PROMPT } = await import('../api/refresh-stay-conscious.js');
  assert.match(STAY_CONSCIOUS_PROMPT, /Each item must be a story, not an observation/);
  assert.match(STAY_CONSCIOUS_PROMPT, /a named organization, person or body did something/);
  assert.match(STAY_CONSCIOUS_PROMPT, /Restating the announcement is not enough/);
  assert.match(STAY_CONSCIOUS_PROMPT, /the page you cite reports the event itself/);
  assert.match(STAY_CONSCIOUS_PROMPT, /Never a restatement of the news\./);
  assert.match(nl.leadWriteUpPrompt(thin, []), /one clear point for conscious marketing/);
});

test('admins can find new stories on demand and publish without posting to Teams; the schedule always posts', () => {
  assert.ok(src.includes("const post = caller.cron ? true : req.body?.post !== false;"));
  assert.ok(src.includes("const posted = post ? await postToChannel(process.env.NEWSLETTER_WEBHOOK_URL, publishedNote(published)) : 'skipped';"));
  assert.ok(app.includes("draftAction('publish', { post: postToTeams })"));
  assert.ok(app.includes('<span>Post to the team channel</span>'));
  assert.ok(app.includes("d.posted === 'skipped' ? ' It was not posted to the team channel.'"));
  assert.ok(app.includes('onClick={() => forceRefresh(newStories)}>Write the draft</button>'));
  assert.ok(app.includes('Find and fact-check new stories first'));
});

test('earned creative looks around the world, and the three shown come from different countries where it can', () => {
  const p = nl.earnedCreativePrompt();
  assert.match(p, /Look around the world, not mainly at the UK: UK work is welcome/);
  ['Campaign Asia', 'Campaign Middle East', 'Mumbrella', 'Strategy (Canada)', 'Meio & Mensagem', 'afaqs'].forEach(o => assert.ok(p.includes(o), o));
  assert.ok(p.includes('"country":"The country where the work ran"'));
  assert.match(nl.earnedCreativePrompt({ haveCountries: ['United Kingdom', 'United Kingdom', 'Brazil'] }), /already has examples from United Kingdom, Brazil\. Find work from other countries\./);
  const ex = (brand, country, published) => ({ brand, country, published });
  const uk = [ex('A', 'UK', '2026-11-05'), ex('B', 'United Kingdom', '2026-11-04'), ex('C', 'England', '2026-11-03')];
  assert.deepEqual(nl.pickSpread(uk).map(e => e.brand), ['A'], 'one per country');
  assert.equal(nl.spreadComplete(uk), false, 'three UK examples send the search out again');
  const mixed = [...uk, ex('D', 'Japan', '2026-10-01'), ex('E', 'USA', '2026-09-01')];
  assert.deepEqual(nl.pickSpread(mixed).map(e => e.brand), ['A', 'D', 'E']);
  assert.deepEqual(nl.pickForIssue(uk).map(e => e.brand), ['A', 'B', 'C'], 'with nothing else, the issue still gets three');
  assert.deepEqual(nl.pickForIssue([ex('A', 'UK', '2026-11-05'), ex('B', 'UK', '2026-11-04'), ex('D', 'Japan', '2026-10-01')]).map(e => e.brand), ['A', 'B', 'D']);
});

test('v4.21.3: three regional searches at once, with free sources the checks can read, run alongside the issue', () => {
  assert.deepEqual(nl.EARNED_CREATIVE_REGIONS.map(r => r.id), ['americas', 'emea', 'apac']);
  const p = nl.earnedCreativePrompt({ region: nl.EARNED_CREATIVE_REGIONS[2], count: 4 });
  assert.match(p, /^Find 4 recent examples/);
  assert.match(p, /Find work that ran in Asia Pacific/);
  assert.match(p, /Campaign Asia, Mumbrella and B&T/);
  ['PRovoke Media', 'Cannes Lions', 'Edelman', 'Weber Shandwick', 'Burson', 'Golin', 'RAMP'].forEach(x => assert.ok(p.includes(x), x));
  assert.match(p, /An agency's own case study is a fair source: say in the coverage line that the figures are the agency's\./);
  assert.match(nl.earnedCreativePrompt(), /Look around the world, not mainly at the UK/, 'without a region, the worldwide brief');
  assert.ok(src.includes('const results = await Promise.all(EARNED_CREATIVE_REGIONS.map(region => {'));
  assert.ok(src.includes('earnedCreative: withCarryOver(await earnedCreativeRun,'));
  assert.ok(src.indexOf('const earnedCreativeRun = (async () => {') < src.indexOf('const leadWriteUp = await writeUpLead('), 'started before the lead write-up, not after everything');
  assert.ok(src.includes('earnedCreativeStop = true;'), 'a run that ends early stops the search');
  assert.ok(src.includes('signal: ctl.signal,'), 'no search runs past the deadline');
});

test('v4.23.0: below three stories, one more search runs for openly readable sources', async () => {
  const sc = await import('../api/refresh-stay-conscious.js');
  const scSrc = readFileSync(new URL('../api/refresh-stay-conscious.js', import.meta.url), 'utf8');
  assert.equal(sc.STORY_FLOOR, 3);
  assert.ok(scSrc.includes('if (chosen.length < STORY_FLOOR && Date.now() - started < RESCUE_START_BY_MS) {'));
  assert.ok(scSrc.includes('openly readable without a subscription'));
  assert.ok(scSrc.includes('chosen = fillStories(chosen, rescue.items);'));
  assert.deepEqual(sc.fillStories([{ headline: 'A', category: 'x' }], [{ headline: 'B', category: 'y' }, { headline: 'C', category: 'y' }]).map(i => i.headline), ['A', 'B', 'C']);
});

test('v4.26.2: the AI story looks first for what AI engines prioritise when people look up a brand', async () => {
  const { STAY_CONSCIOUS_PROMPT, widerPrompt } = await import('../api/refresh-stay-conscious.js');
  assert.match(STAY_CONSCIOUS_PROMPT, /what AI assistants and AI search prioritise when people use them to look up a brand/);
  assert.match(STAY_CONSCIOUS_PROMPT, /reputation, credibility, relevance, trust and benefits/);
  assert.match(STAY_CONSCIOUS_PROMPT, /ChatGPT, Gemini, Claude, Perplexity, Copilot, Grok and Google's AI Overviews and AI Mode/);
  assert.match(STAY_CONSCIOUS_PROMPT, /Include one AI & Search story about how AI engines source and present brands/);
  assert.match(STAY_CONSCIOUS_PROMPT, /do not stretch a weaker AI story to fit/);
  assert.match(STAY_CONSCIOUS_PROMPT, /At most one story about AI/, 'still one at most');
  assert.ok(widerPrompt('', { need: 2 }).includes('what AI assistants and AI search prioritise'), 'backups follow the same brief');
  assert.ok(!/[—–]/.test(STAY_CONSCIOUS_PROMPT));
});
