// ─────────────────────────────────────────────────────────────
// THE IMPACT VOICE INDEX (v5.11.0, framework 2.20, version IVI-1)
//
// How well a brand turns real sustainability and impact progress into a story
// people hear and believe, out of 100. Eight tests, one per idea in Antenna's
// Impact Leaders deck, rolled into the deck's four foundations: Relevance,
// Authenticity and Reputation 30 points each, Trust 10 (so candour and
// verification never weigh more than a tenth of the index).
//
// Measured where it can be: reading level, jargon, ladder coverage and the
// trends are calculated here; ChatGPT classifies sentences and compares the
// two stories, with quotes that are checked against the pages. A measure with
// no data counts neither way: its points are spread across the rest of its
// test. The index moves the Compass score through a capped attribute
// adjustment (applyImpactVoice), applied in code after the scoring pass.
// It replaces the sustainability narrative read from 5.11.0.
// ─────────────────────────────────────────────────────────────

import { ATTRIBUTES, computeTrustLenses } from '../data/rubric.js';
import { progressVoiceVerdict } from '../data/thesis.js';
import { readJsonLoose } from './outsideIn.js';

export const IMPACT_VERSION = 'IVI-1';
export const IMPACT_FROM = '2.20';
export const IMPACT_NAME = 'Impact Voice Index';
export const MAX_ADJUSTMENT = 5;

export const FOUNDATIONS = [
  { id: 'relevance', name: 'Relevance', line: 'Your impact story connects to what your audiences are looking for now.' },
  { id: 'authenticity', name: 'Authenticity', line: 'Your claims match what you do and what others can verify.' },
  { id: 'trust', name: 'Trust', line: 'Your claims hold up to scrutiny from media, buyers and regulators.' },
  { id: 'reputation', name: 'Reputation', line: 'You are known and respected for the progress you have made.' },
];

export const TESTS = [
  { id: 'visible', name: 'Visible progress', idea: 'The invisible progress problem', weight: 15, foundation: 'reputation' },
  { id: 'quiet', name: 'Not going quiet', idea: 'The cost of quiet', weight: 5, foundation: 'reputation' },
  { id: 'engine', name: 'Engine, not brake', idea: 'An engine, not a brake', weight: 10, foundation: 'authenticity' },
  { id: 'middle', name: 'The missing middle', idea: 'The missing middle', weight: 20, foundation: 'relevance' },
  { id: 'story', name: 'One brand, one story', idea: 'What breaks through', weight: 20, foundation: 'authenticity' },
  { id: 'scars', name: 'Show your scars', idea: 'A vision without learnings is hollow', weight: 10, foundation: 'trust' },
  { id: 'growth', name: 'The growth case', idea: 'Make the growth case', weight: 10, foundation: 'relevance' },
  { id: 'earned', name: 'Earned is our standard', idea: 'Everything is earned', weight: 10, foundation: 'reputation' },
];

// Which tests inform which attribute (the spec's table).
export const ATTRIBUTE_TESTS = {
  AWAKE: ['visible', 'quiet', 'earned'],
  AWARE: ['middle'],
  REFLECTIVE: ['story', 'scars'],
  ATTENTIVE: ['story'],
  COGENT: ['scars', 'growth'],
  SENTIENT: ['engine', 'middle'],
  VISIONARY: ['engine'],
  INTENTIONAL: ['growth', 'visible'],
};

// Grades (v5.11.1), so the index never reads as a second score out of 100:
// A is great, B good, C satisfactory, D an issue, E a fail. Plus and minus
// only on the headline grade; the eight tests show a plain letter. Clients
// read E as "Needs urgent attention".
export const BANDS = [
  { id: 'great', min: 80, letter: 'A', word: 'Great' },
  { id: 'good', min: 65, letter: 'B', word: 'Good' },
  { id: 'satisfactory', min: 50, letter: 'C', word: 'Satisfactory' },
  { id: 'issue', min: 35, letter: 'D', word: 'An issue' },
  { id: 'fail', min: 0, letter: 'E', word: 'Fail', client: 'Needs urgent attention' },
];
const STEPS = [[90, 'A+'], [85, 'A'], [80, 'A-'], [75, 'B+'], [70, 'B'], [65, 'B-'], [60, 'C+'], [55, 'C'], [50, 'C-'], [45, 'D+'], [40, 'D'], [35, 'D-'], [0, 'E']];
export const gradeOf = (n) => (n == null ? null : STEPS.find(([min]) => n >= min)[1]);
export const bandOf = (n) => (n == null ? null : BANDS.find(b => n >= b.min).id);
export const letterOf = (n) => (n == null ? null : BANDS.find(b => n >= b.min).letter);
export const bandWord = (id, { client = false } = {}) => { const b = BANDS.find(x => x.id === id); return b ? (client && b.client) || b.word : 'Not measured'; };

// ── Word lists ──
export const IMPACT_RE = /\b(sustainab\w*|climate|carbon|emission\w*|net[- ]zero|decarboni[sz]\w*|renewable\w*|clean energy|environment\w*|esg|social impact|positive impact|impact report|biodiversity|circular\w*|recycl\w*|waste|water stewardship|nature[- ]positive|planet|greenhouse|ghg|scope [123]|diversity|inclusion|equity|communit(y|ies)|purpose[- ]driven|responsib(le|ility) sourc\w*|fair trade|living wage|electrif\w*|efficien(t|cy) energy|energy efficien\w*)\b/i;
const BRAKE_RE = /\b(compl(y|ies|iance|iant)|regulat\w*|obligat\w*|requirement\w*|mandat\w*|disclos\w*|mitigat\w*|burden\w*|sacrific\w*|trade-?offs?|compromis\w*|complex\w*|challeng\w*|constrain\w*|pressure\w*|risk\w*|duty|must)\b/i;
const ENGINE_RE = /\b(innovat\w*|breakthrough\w*|pioneer\w*|advantage\w*|growth|opportunit\w*|better|faster|cheaper|perform\w*|explor\w*|discover\w*|invent\w*|build\w*|creat\w*|integrity|honest\w*|transparen\w*|proof|proven|verified|lead\w*|future)\b/i;
export const JARGON = ['scope 1', 'scope 2', 'scope 3', 'materiality', 'double materiality', 'gri', 'sasb', 'tcfd', 'issb', 'csrd', 'tnfd', 'ghg', 'tco2e', 'co2e', 'science-based', 'sbti', 'net-zero pathway', 'net zero pathway', 'decarbonization trajectory', 'decarbonisation trajectory', 'carbon intensity', 'abatement', 'value chain emissions', 'paris-aligned', 'transition plan', 'baseline year', 'esg integration', 'stakeholder capitalism', 'kpis', 'sdgs', 'un sdg', 'offsetting', 'insetting', 'mitigation hierarchy', 'just transition'];
const COMMERCIAL_AREAS = ['home', 'products', 'solutions', 'industries', 'cases'];

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const r1 = (n) => Math.round(n * 10) / 10;
const words = (t) => String(t || '').toLowerCase().match(/[a-z][a-z'’-]*/g) || [];

// Flesch-Kincaid grade level (English).
const syllables = (w) => {
  const s = w.toLowerCase().replace(/[^a-z]/g, '').replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = s.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
};
export function readingGrade(text) {
  const sents = String(text || '').split(/[.!?]+\s|\n+/).filter(x => words(x).length >= 3);
  const ws = words(text);
  if (sents.length < 2 || ws.length < 30) return null;
  const syl = ws.reduce((t, w) => t + syllables(w), 0);
  return r1(0.39 * (ws.length / sents.length) + 11.8 * (syl / ws.length) - 15.59);
}
export function jargonRate(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9- ]+/g, ' ').replace(/\s+/g, ' ')} `;
  const n = words(text).length;
  if (n < 30) return null;
  const hits = JARGON.reduce((c, j) => c + (t.split(` ${j} `).length - 1), 0);
  return r1(hits / n * 1000);
}

// ── Measured from the pages ──
export function impactSentences(pages, { max = 120 } = {}) {
  const out = [];
  const seen = new Set();
  (pages || []).forEach(p => {
    String(p.text || '').replace(/[#*_>|]+/g, ' ').split(/(?<=[.!?])\s+|\n+/).forEach(s => {
      const t = s.replace(/\s+/g, ' ').trim();
      const n = words(t).length;
      if (n < 6 || n > 60 || !IMPACT_RE.test(t)) return;
      const k = t.toLowerCase().slice(0, 120);
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ text: t.slice(0, 400), url: p.url, area: p.area || null });
    });
  });
  // Spread across pages, so one long report page cannot fill the sample.
  const byPage = {};
  out.forEach(x => { (byPage[x.url] ||= []).push(x); });
  const lists = Object.values(byPage);
  const picked = [];
  for (let i = 0; picked.length < max && lists.some(l => l.length > i); i++) lists.forEach(l => { if (l[i] && picked.length < max) picked.push(l[i]); });
  return picked.map((x, i) => ({ n: i + 1, ...x }));
}
const hasProof = (t) => /\d|certif|verified|b corp|sbti|ecovadis|cdp|iso 14001/i.test(t);

export function pageMeasures(pages, sentences) {
  const urls = new Set(sentences.map(s => s.url));
  const commercial = (pages || []).filter(p => COMMERCIAL_AREAS.includes(p.area));
  const ladder = commercial.map(p => ({ url: p.url, area: p.area, proof: sentences.some(s => s.url === p.url && hasProof(s.text)) }));
  const copy = sentences.map(s => s.text).join('. ');
  const brake = sentences.filter(s => BRAKE_RE.test(s.text) && !ENGINE_RE.test(s.text)).length;
  const engine = sentences.filter(s => ENGINE_RE.test(s.text) && !BRAKE_RE.test(s.text)).length;
  return {
    pagesRead: (pages || []).length,
    pagesWithImpact: (pages || []).filter(p => urls.has(p.url)).length,
    sentences: sentences.length,
    ladder,
    readingGrade: readingGrade(copy),
    jargonPer1000: jargonRate(copy),
    codeEngineShare: brake + engine >= 3 ? Math.round(engine / (brake + engine) * 100) : null,
  };
}

// Impact mentions per 1,000 words in a block of text (archive copies).
export function impactDensity(text) {
  const ws = words(text);
  if (ws.length < 80) return null;
  const hits = String(text).split(/(?<=[.!?])\s+|\n+/).filter(s => IMPACT_RE.test(s)).length;
  return r1(hits / ws.length * 1000);
}
export const isImpactNews = (item) => IMPACT_RE.test(`${item?.title || ''} ${item?.snippet || ''}`);

// The trend: recent against earlier, as a relative change (-1 to +inf).
export function trendChange(series) {
  const pts = (series || []).filter(p => p.value != null);
  const recent = pts.filter(p => p.yearsAgo <= 1);
  const older = pts.filter(p => p.yearsAgo >= 2);
  if (!recent.length || !older.length) return null;
  const avg = (xs) => xs.reduce((t, p) => t + p.value, 0) / xs.length;
  const a = avg(recent), b = avg(older);
  if (b === 0) return a > 0 ? 1 : null;
  return r1((a - b) / b * 100) / 100;
}

// ── The ChatGPT pass ──
const FRAMES = ['obligation', 'complexity', 'compromise', 'innovation', 'exploration', 'integrity', 'neutral'];
const ENGINE_FRAMES = ['innovation', 'exploration', 'integrity'];
const str = { type: 'string' };
const obj = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });
const arr = (items) => ({ type: 'array', items });
const en = (values) => ({ type: 'string', enum: values });

export const IMPACT_SCHEMA = obj({
  summary: str,
  tags: arr(obj({ n: { type: 'integer' }, frame: en(FRAMES), benefit: { type: 'boolean' } })),
  audience: en(['advocates', 'middle', 'skeptics', 'insiders', 'none']),
  audienceWhy: str,
  commercialStory: str,
  impactStory: str,
  alignment: { type: 'integer' },
  alignmentWhy: str,
  progress: en(['limited', 'moderate', 'strong']),
  voice: en(['quiet', 'audible', 'loud']),
  progressWhy: str,
  scars: obj({ datedTargets: { type: 'boolean' }, progressReported: { type: 'boolean' }, candour: en(['none', 'some', 'strong']), candourQuote: str, consistency: { type: 'integer' }, consistencyNote: str }),
  growth: obj({ valueLink: en(['none', 'some', 'strong']), valueQuote: str, quantifiedProof: { type: 'boolean' }, proofQuote: str }),
  engines: arr(obj({ engine: str, namesSpecific: { type: 'boolean' }, connectsToOffer: { type: 'boolean' }, note: str })),
  newsTone: en(['positive', 'mixed', 'negative', 'none']),
  verification: arr(obj({ scheme: en(['SBTi', 'B Corp', 'CDP', 'EcoVadis', 'Other']), status: str, url: str })),
  recognition: arr(obj({ name: str, url: str })),
  investor: obj({ mentioned: en(['yes', 'no', 'unknown']), note: str, url: str }),
  gaps: arr(str),
  recommendations: arr(obj({ title: str, detail: str })),
});

const clipT = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

export function impactBrief({ brand, url, sector, sentences, pages, report, engines, news, full }) {
  const commercial = (pages || []).filter(p => COMMERCIAL_AREAS.includes(p.area)).slice(0, 6);
  return `You are a senior sustainability communications strategist at Antenna Group. Assess how ${brand} (${url}${sector ? `, ${sector}` : ''}) tells its sustainability and impact story, for the Impact Voice Index. Return only the JSON the schema asks for.

THE IDEAS BEING TESTED
- The invisible progress problem: real progress that customers never hear about.
- An engine, not a brake: impact framed as innovation, exploration and integrity, not obligation, complexity and compromise.
- The missing middle: most people (64%) are persuadable, not advocates (25%) or skeptics (11%); stories written for advocates or for investors and regulators miss them.
- One brand, one story: impact woven into the commercial brand, not housed beside it in a report.
- Show your scars: honesty about missed targets, hard areas and open questions builds trust.
- Make the growth case: impact tied to customer value, cost, performance and commercial results.
- Earned is our standard: impact stories others choose to cover and recognise.

WHAT TO RETURN
- tags: one entry per numbered impact sentence below, its frame (obligation, complexity or compromise; innovation, exploration or integrity; neutral when it is a plain statement), and benefit = true when it names a benefit to the customer (cost, health, performance, ease, quality).
- audience: who the impact copy is mainly written for: advocates (the already committed, ESG language), middle (everyday benefit and relevance), skeptics (defensive, rebutting), insiders (investors and regulators), none (no impact copy).
- commercialStory and impactStory: each in one sentence, as the site tells them. alignment: 1 to 10, how far they are one story (10 = impact is part of the commercial story).
- progress (limited, moderate, strong): real progress evidenced (targets, programmes, reported results, verification). voice (quiet, audible, loud): how widely it is told to customers, partners and markets.
- scars: dated targets present; progress reported against them; candour (none, some, strong) about misses, hard areas, trade-offs or open questions, with a quote copied exactly from the material; consistency 1 to 10 between the report and the marketing.
- growth: how far impact is tied to customer value (none, some, strong) with an exact quote; quantifiedProof = a case study or claim whose impact result is also a cost or performance result, with an exact quote.
- engines: one entry per AI engine answer below: namesSpecific = it names a specific programme, target or result; connectsToOffer = it connects the impact to what the brand sells.
- newsTone: the tone of the impact coverage listed below.
- ${full ? 'verification: search the web for SBTi validated targets, B Corp certification, a CDP score and an EcoVadis rating, each with the source URL; leave out any you cannot source. recognition: impact awards, rankings or certifications, with source URLs. investor: whether leadership talks about sustainability or impact in earnings calls or investor communications, with a source URL (unknown if you cannot tell).' : 'verification and recognition: return empty arrays; investor: mentioned "unknown". Do not search the web.'}
- gaps: the three biggest gaps in how the impact story is told. recommendations: three, each a title and one or two sentences.
- summary: two sentences for the brand's leadership.

Rules: quote only words that appear in the material, exactly. No invented facts, numbers or sources. Plain US English, no em dashes.

NUMBERED IMPACT SENTENCES (from the website)
${(sentences || []).map(s => `${s.n}. ${s.text}`).join('\n') || 'None found.'}

COMMERCIAL PAGES (excerpts)
${commercial.map(p => `[${p.areaLabel || p.area}] ${p.url}\n${clipT(p.text, 1500)}`).join('\n\n') || 'None found.'}

SUSTAINABILITY OR ESG REPORT (excerpt)
${report?.text ? `${report.url}\n${clipT(report.text, 14000)}` : 'Not found.'}

WHAT AI ENGINES SAY ABOUT ITS IMPACT
${(engines || []).filter(e => e.text).map(e => `${e.name}: ${clipT(e.text, 1500)}`).join('\n\n') || 'Not gathered.'}

IMPACT NEWS, LAST 12 MONTHS
${(news?.impactItems || []).slice(0, 25).map(n => `- ${n.source || ''}: ${n.title}`).join('\n') || 'None found.'}`;
}

// Parses the ChatGPT pass. Quotes not found in the material are dropped.
const normQ = (t) => String(t ?? '').toLowerCase().replace(/[“”"‘’'`]/g, '').replace(/[—–-]/g, ' ').replace(/[.…]+$/g, '').replace(/\s+/g, ' ').trim();
const quoted = (q, hay) => { const n = normQ(q); return n.length >= 12 && hay.includes(n) ? clipT(q, 300) : ''; };
const isUrl = (u) => /^https?:\/\/[^\s]+\.[^\s]+/.test(String(u || ''));

export function normalizeImpact(raw, { material = '', sentences = [], engines = [] } = {}) {
  const j = typeof raw === 'object' && raw ? raw : readJsonLoose(raw);
  if (!j || typeof j !== 'object') return null;
  const hay = normQ(material);
  const one = (v, list, d) => (list.includes(v) ? v : d);
  const nums = new Set(sentences.map(s => s.n));
  const tags = (Array.isArray(j.tags) ? j.tags : []).filter(t => nums.has(Number(t?.n))).map(t => ({ n: Number(t.n), frame: one(t.frame, FRAMES, 'neutral'), benefit: !!t.benefit }));
  const engNames = engines.filter(e => e.text).map(e => e.name.toLowerCase());
  return {
    summary: clipT(j.summary, 500),
    tags,
    audience: one(j.audience, ['advocates', 'middle', 'skeptics', 'insiders', 'none'], 'none'),
    audienceWhy: clipT(j.audienceWhy, 300),
    commercialStory: clipT(j.commercialStory, 300),
    impactStory: clipT(j.impactStory, 300),
    alignment: Number.isFinite(Number(j.alignment)) ? clamp(Math.round(Number(j.alignment)), 1, 10) : null,
    alignmentWhy: clipT(j.alignmentWhy, 300),
    progress: one(j.progress, ['limited', 'moderate', 'strong'], 'limited'),
    voice: one(j.voice, ['quiet', 'audible', 'loud'], 'quiet'),
    progressWhy: clipT(j.progressWhy, 300),
    scars: {
      datedTargets: !!j.scars?.datedTargets,
      progressReported: !!j.scars?.progressReported,
      candour: one(j.scars?.candour, ['none', 'some', 'strong'], 'none'),
      candourQuote: quoted(j.scars?.candourQuote, hay),
      consistency: Number.isFinite(Number(j.scars?.consistency)) ? clamp(Math.round(Number(j.scars.consistency)), 1, 10) : null,
      consistencyNote: clipT(j.scars?.consistencyNote, 300),
    },
    growth: {
      valueLink: one(j.growth?.valueLink, ['none', 'some', 'strong'], 'none'),
      valueQuote: quoted(j.growth?.valueQuote, hay),
      quantifiedProof: !!j.growth?.quantifiedProof,
      proofQuote: quoted(j.growth?.proofQuote, hay),
    },
    engines: (Array.isArray(j.engines) ? j.engines : []).filter(e => engNames.includes(String(e?.engine || '').toLowerCase())).map(e => ({ engine: clipT(e.engine, 30), namesSpecific: !!e.namesSpecific, connectsToOffer: !!e.connectsToOffer, note: clipT(e.note, 200) })),
    newsTone: one(j.newsTone, ['positive', 'mixed', 'negative', 'none'], 'none'),
    verification: (Array.isArray(j.verification) ? j.verification : []).filter(v => isUrl(v?.url)).map(v => ({ scheme: one(v.scheme, ['SBTi', 'B Corp', 'CDP', 'EcoVadis', 'Other'], 'Other'), status: clipT(v.status, 120), url: clipT(v.url, 400) })).slice(0, 6),
    recognition: (Array.isArray(j.recognition) ? j.recognition : []).filter(v => isUrl(v?.url) && v?.name).map(v => ({ name: clipT(v.name, 120), url: clipT(v.url, 400) })).slice(0, 6),
    investor: { mentioned: one(j.investor?.mentioned, ['yes', 'no', 'unknown'], 'unknown'), note: clipT(j.investor?.note, 240), url: isUrl(j.investor?.url) ? clipT(j.investor.url, 400) : '' },
    gaps: (Array.isArray(j.gaps) ? j.gaps : []).map(g => clipT(g, 240)).filter(Boolean).slice(0, 3),
    recommendations: (Array.isArray(j.recommendations) ? j.recommendations : []).map(x => ({ title: clipT(x?.title, 90), detail: clipT(x?.detail, 300) })).filter(x => x.title).slice(0, 3),
  };
}

// ── Scoring ──
// A measure: { label, points, max, value?, na? }. Missing data (na) counts
// neither way: the test scores what it has, out of what it has.
const m = (label, max, frac, value = null, note = '') => (frac == null ? { label, max, points: null, na: true, value, note } : { label, max, points: r1(clamp(frac, 0, 1) * max), value, note });
const yn = (b) => (b ? 'yes' : 'no');
const lin = (v, best, worst) => (v == null ? null : best < worst ? clamp((worst - v) / (worst - best), 0, 1) : clamp((v - worst) / (best - worst), 0, 1));
const testScore = (measures, penalty = 0) => {
  const have = measures.filter(x => !x.na);
  if (!have.length) return null;
  const max = have.reduce((t, x) => t + x.max, 0);
  return clamp(Math.round(have.reduce((t, x) => t + x.points, 0) / max * 100 - penalty), 0, 100);
};

export function scoreImpact({ pageM, judged, news, archive, greenClaims, full }) {
  const j = judged || {};
  const tags = j.tags || [];
  const tagged = tags.filter(t => t.frame !== 'neutral');
  const engineTags = tagged.filter(t => ENGINE_FRAMES.includes(t.frame)).length;
  const engineShare = tagged.length >= 3 ? Math.round(engineTags / tagged.length * 100) : null;
  const engJ = j.engines || [];
  const commercial = pageM?.ladder || [];
  const ladderShare = commercial.length ? commercial.filter(x => x.proof).length / commercial.length : null;
  const newsShare = news?.items?.length >= 5 ? news.items.filter(isImpactNews).length / news.items.length : null;
  const series = [
    ...(archive || []).filter(p => p.density != null).map(p => ({ yearsAgo: p.yearsAgo, value: p.density })),
  ];
  const archiveChange = trendChange(series);
  const newsChange = trendChange((news?.byYear || []).filter(y => y.total >= 5).map(y => ({ yearsAgo: y.yearsAgo, value: y.impact / y.total })));
  const changes = [archiveChange, newsChange].filter(x => x != null);
  const change = changes.length ? r1(changes.reduce((t, x) => t + x, 0) / changes.length * 100) / 100 : null;
  const outlets = news?.impactItems ? new Set(news.impactItems.map(n => String(n.source || '').toLowerCase()).filter(Boolean)).size : null;
  const high = greenClaims?.counts ? Number(greenClaims.counts.high) || 0 : null;
  const sep = pageM?.separation || null;

  const tests = {
    visible: [
      m('Site pages carrying an impact statement', 40, pageM?.pagesRead ? (pageM.pagesWithImpact / pageM.pagesRead) / 0.3 : null, pageM?.pagesRead ? `${pageM.pagesWithImpact} of ${pageM.pagesRead}` : null),
      m('Share of recent news about impact', 30, newsShare == null ? null : newsShare / 0.2, newsShare == null ? null : `${Math.round(newsShare * 100)}%`),
      m('AI engines that name a specific programme or result', 30, engJ.length ? engJ.filter(e => e.namesSpecific).length / engJ.length : null, engJ.length ? `${engJ.filter(e => e.namesSpecific).length} of ${engJ.length}` : null),
    ],
    quiet: [m('Impact mentions now against earlier years', 100, change == null ? null : 1 + Math.min(0, change), change == null ? null : `${change >= 0 ? '+' : ''}${Math.round(change * 100)}%`)],
    engine: [m('Impact framed as innovation, exploration or integrity', 100, engineShare == null ? null : engineShare / 80, engineShare == null ? null : `${engineShare}%`)],
    middle: [
      m('Reading level of impact copy', 30, lin(pageM?.readingGrade, 10, 16), pageM?.readingGrade == null ? null : `Grade ${pageM.readingGrade}`),
      m('ESG jargon per 1,000 words', 25, lin(pageM?.jargonPer1000, 5, 20), pageM?.jargonPer1000 == null ? null : String(pageM.jargonPer1000)),
      m('Impact statements that name a customer benefit', 30, tags.length >= 3 ? (tags.filter(t => t.benefit).length / tags.length) / 0.5 : null, tags.length >= 3 ? `${Math.round(tags.filter(t => t.benefit).length / tags.length * 100)}%` : null),
      m('Written for the persuadable middle', 15, j.audience === 'none' || !j.audience ? null : j.audience === 'middle' ? 1 : j.audience === 'advocates' ? 0.4 : 0, j.audience ? AUDIENCE_WORDS[j.audience] : null),
    ],
    story: [
      m('Commercial pages with an impact proof point', 40, ladderShare == null ? null : ladderShare / 0.5, ladderShare == null ? null : `${commercial.filter(x => x.proof).length} of ${commercial.length}`),
      m('Commercial and impact stories told as one', 35, j.alignment == null ? null : (j.alignment - 1) / 9, j.alignment == null ? null : `${j.alignment} of 10`),
      m('AI engines that connect impact to what you sell', 25, engJ.length ? engJ.filter(e => e.connectsToOffer).length / engJ.length : null, engJ.length ? `${engJ.filter(e => e.connectsToOffer).length} of ${engJ.length}` : null),
    ],
    scars: [
      m('Dated targets', 15, judged ? (j.scars?.datedTargets ? 1 : 0) : null, judged ? yn(j.scars?.datedTargets) : null),
      m('Progress reported against them', 15, judged ? (j.scars?.progressReported ? 1 : 0) : null, judged ? yn(j.scars?.progressReported) : null),
      m('Candour about misses and hard areas', 25, judged ? { none: 0, some: 0.5, strong: 1 }[j.scars?.candour] ?? 0 : null, j.scars?.candour || null),
      m('Same claims in the report and the marketing', 15, j.scars?.consistency == null ? null : (j.scars.consistency - 1) / 9, j.scars?.consistency == null ? null : `${j.scars.consistency} of 10`),
      m('External verification found', 15, full ? Math.min(1, (j.verification || []).length / 3) : null, full ? String((j.verification || []).length) : null),
      m('Green claims risk', 15, high == null ? null : Math.max(0, 15 - 5 * high) / 15, high == null ? null : `${high} high-risk`),
    ],
    growth: [
      m('Impact tied to customer value', 40, judged ? { none: 0, some: 0.5, strong: 1 }[j.growth?.valueLink] ?? 0 : null, j.growth?.valueLink || null),
      m('Impact in investor communications', 30, full && j.investor?.mentioned !== 'unknown' && j.investor ? (j.investor.mentioned === 'yes' ? 1 : 0) : null, full ? j.investor?.mentioned || null : null),
      m('Quantified commercial proof', 30, judged ? (j.growth?.quantifiedProof ? 1 : 0) : null, judged ? yn(j.growth?.quantifiedProof) : null),
    ],
    earned: [
      m('Outlets covering an impact story, last 12 months', 40, outlets == null ? null : outlets / 10, outlets == null ? null : String(outlets)),
      m('Tone of that coverage', 25, !j.newsTone || j.newsTone === 'none' ? null : { positive: 1, mixed: 0.6, negative: 0 }[j.newsTone], j.newsTone && j.newsTone !== 'none' ? j.newsTone : null),
      m('Third-party recognition', 35, full ? Math.min(1, (j.recognition || []).length / 2) : null, full ? String((j.recognition || []).length) : null),
    ],
  };
  const penalty = sep === 'other-host' ? 10 : sep === 'pdf-only' ? 5 : 0;
  const rows = TESTS.map(t => {
    const score = testScore(tests[t.id], t.id === 'story' ? penalty : 0);
    return { id: t.id, name: t.name, idea: t.idea, weight: t.weight, foundation: t.foundation, score, grade: letterOf(score), band: bandOf(score), measures: tests[t.id], ...(t.id === 'story' && penalty ? { penalty, separation: sep } : {}) };
  });
  const wavg = (xs) => { const h = xs.filter(x => x.score != null); const w = h.reduce((t, x) => t + x.weight, 0); return w ? Math.round(h.reduce((t, x) => t + x.score * x.weight, 0) / w) : null; };
  const foundations = FOUNDATIONS.map(f => { const s = wavg(rows.filter(r => r.foundation === f.id)); return { ...f, score: s, band: bandOf(s), points: TESTS.filter(t => t.foundation === f.id).reduce((t, x) => t + x.weight, 0) }; });
  const index = wavg(rows);
  const verdict = judged ? progressVoiceVerdict(j.progress, j.voice) : null;
  return {
    index, grade: gradeOf(index), band: bandOf(index), tests: rows, foundations, verdict,
    progress: judged ? j.progress : null, voice: judged ? j.voice : null,
    goingQuiet: change != null && change <= -0.3 && ['moderate', 'strong'].includes(j.progress),
    trend: { change, archive: (archive || []).map(p => ({ yearsAgo: p.yearsAgo, label: p.label, density: p.density })), news: news?.byYear || [] },
    framing: { engineShare, codeEngineShare: pageM?.codeEngineShare ?? null, flagged: engineShare != null && pageM?.codeEngineShare != null && Math.abs(engineShare - pageM.codeEngineShare) > 25, counts: Object.fromEntries(FRAMES.map(f => [f, tags.filter(t => t.frame === f).length])) },
  };
}

// ── The attribute adjustment ──
// Each attribute moves by (the average of its tests - 50) / 10, rounded,
// never more than 5 points either way. No index, nothing moves.
export function impactAdjustments(impact) {
  if (!impact?.tests) return null;
  const by = Object.fromEntries(impact.tests.map(t => [t.id, t.score]));
  return Object.fromEntries(Object.entries(ATTRIBUTE_TESTS).map(([attr, ids]) => {
    const v = ids.map(id => by[id]).filter(x => x != null);
    if (!v.length) return [attr, 0];
    const avg = v.reduce((t, x) => t + x, 0) / v.length;
    return [attr, clamp(Math.round((avg - 50) / 10), -MAX_ADJUSTMENT, MAX_ADJUSTMENT) || 0];
  }));
}
const versionAtLeastLocal = (v, min) => { const a = String(v || '0').split('.').map(Number), b = String(min).split('.').map(Number); for (let i = 0; i < Math.max(a.length, b.length); i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); } return true; };
export function applyImpactVoice(scores, impact, frameworkVersion = null) {
  if (!scores || !impact?.tests || !versionAtLeastLocal(frameworkVersion, IMPACT_FROM)) return scores;
  const adj = impactAdjustments(impact);
  const out = { ...scores };
  ATTRIBUTES.forEach(a => {
    const e = out[a.id];
    const d = adj?.[a.id] || 0;
    if (!e || typeof e.score !== 'number') return;
    const score = clamp(e.score + d, 0, 100);
    out[a.id] = { ...e, impactVoiceApplied: score - e.score, score };
  });
  out.impactVoice = { index: impact.index, grade: impact.grade ?? gradeOf(impact.index), adjustments: adj, version: IMPACT_VERSION, foundationShifts: foundationShifts(out, frameworkVersion) };
  return out;
}

// What the index moved in the four foundations (v5.11.1): each foundation
// worked out from the attribute scores with and without the adjustment.
export function foundationShifts(scores, frameworkVersion = null) {
  if (!scores || !ATTRIBUTES.every(a => Number.isFinite(scores[a.id]?.score))) return null;
  const before = { ...scores };
  ATTRIBUTES.forEach(a => { before[a.id] = { ...scores[a.id], score: scores[a.id].score - (scores[a.id].impactVoiceApplied || 0) }; });
  const lens = (sc) => { const l = computeTrustLenses(sc, sc.trustFindings || [], { frameworkVersion }); return l ? { ...Object.fromEntries(l.rows.map(r => [r.id, r.score ?? null])), authenticity: l.foundation?.score ?? null } : {}; };
  const a = lens(scores), b = lens(before);
  return FOUNDATIONS.map(f => ({ id: f.id, name: f.name, before: b[f.id] ?? null, after: a[f.id] ?? null, delta: a[f.id] != null && b[f.id] != null ? a[f.id] - b[f.id] : null }));
}
export const shiftWord = (d) => (d == null ? '-' : d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : '0');

// ── Text for prompts and reports ──
const testLine = (t) => `${t.name} (${t.weight} points): ${t.score == null ? 'not measured' : `grade ${t.grade} (${t.score}/100, ${bandWord(t.band)})`}. ${t.measures.filter(x => !x.na).map(x => `${x.label}${x.value ? ` ${x.value}` : ''}`).join('; ')}`;
export function impactPromptBlock(iv) {
  if (!iv?.tests) return '';
  return `IMPACT VOICE INDEX (${IMPACT_VERSION}): grade ${iv.grade ?? '-'} (${iv.index ?? '-'}/100, ${bandWord(iv.band)}).${iv.verdict ? ` Verdict: ${iv.verdict.label}, ${iv.verdict.meaning}` : ''}${iv.goingQuiet ? ' The brand is going quiet: impact mentions are falling while progress is real.' : ''}
How well the brand turns real sustainability and impact progress into a story people hear and believe. Each test, with the attributes it informs:
${iv.tests.map(t => `- ${testLine(t)} -> ${Object.entries(ATTRIBUTE_TESTS).filter(([, ids]) => ids.includes(t.id)).map(([a]) => a).join(', ')}`).join('\n')}
${iv.summary ? `Summary: ${iv.summary}` : ''}
Use this as evidence for the attributes named. Code adds a capped adjustment from these tests after scoring, so do not adjust a score for the index itself.`;
}
export function impactText(iv) {
  if (!iv?.tests) return '';
  return `Impact Voice Index grade ${iv.grade ?? '-'} (${bandWord(iv.band, { client: true })})${iv.verdict ? `, ${iv.verdict.label}` : ''}. ${iv.tests.map(t => `${t.name} ${t.grade ?? '-'}`).join(', ')}. ${iv.summary || ''} Gaps: ${(iv.gaps || []).join(' ')}`.trim();
}

// The whole result, from gathered material and the ChatGPT pass.
export function buildImpactVoice({ gathered, judged, full = false, model = null }) {
  const score = scoreImpact({ pageM: gathered.pageM, judged, news: gathered.news, archive: gathered.archive, greenClaims: gathered.greenClaims, full });
  const q = (n) => (gathered.sentences || []).find(s => s.n === n);
  const quotesFor = (frames) => (judged?.tags || []).filter(t => frames.includes(t.frame)).map(t => q(t.n)).filter(Boolean).slice(0, 2).map(s => ({ text: s.text, url: s.url }));
  return {
    version: IMPACT_VERSION, full, model,
    ...score,
    summary: judged?.summary || '',
    audience: judged?.audience || null, audienceWhy: judged?.audienceWhy || '',
    commercialStory: judged?.commercialStory || '', impactStory: judged?.impactStory || '', alignmentWhy: judged?.alignmentWhy || '',
    progressWhy: judged?.progressWhy || '',
    scars: judged?.scars || null, growth: judged?.growth || null,
    engines: judged?.engines || [], verification: judged?.verification || [], recognition: judged?.recognition || [], investor: judged?.investor || null,
    gaps: judged?.gaps || [], recommendations: judged?.recommendations || [],
    quotes: { brake: quotesFor(['obligation', 'complexity', 'compromise']), engine: quotesFor(ENGINE_FRAMES) },
    ladder: gathered.pageM?.ladder || [],
    readingGrade: gathered.pageM?.readingGrade ?? null, jargonPer1000: gathered.pageM?.jargonPer1000 ?? null,
    report: gathered.report ? { url: gathered.report.url, found: true } : { found: false },
    outlets: (gathered.news?.impactItems || []).slice(0, 8).map(n => ({ source: n.source, title: n.title, link: n.link })),
    found: gathered.found || {},
    ranAt: new Date().toISOString(),
  };
}

// What a client may see: whitelisted.
export function clientImpactVoice(iv, { shifts = null } = {}) {
  if (!iv?.tests) return null;
  return JSON.parse(JSON.stringify({
    version: iv.version, grade: iv.grade ?? gradeOf(iv.index), band: iv.band ?? bandOf(iv.index), verdict: iv.verdict, progress: iv.progress, voice: iv.voice, goingQuiet: iv.goingQuiet,
    foundationShifts: shifts || null,
    tests: iv.tests.map(t => ({ id: t.id, name: t.name, weight: t.weight, foundation: t.foundation, grade: t.grade ?? letterOf(t.score), band: t.band ?? bandOf(t.score), measures: t.measures })),
    trend: iv.trend, framing: iv.framing, quotes: iv.quotes, audience: iv.audience, readingGrade: iv.readingGrade, jargonPer1000: iv.jargonPer1000,
    ladder: iv.ladder, scars: iv.scars, growth: iv.growth, verification: iv.verification, recognition: iv.recognition,
    summary: iv.summary, gaps: iv.gaps, recommendations: iv.recommendations, outlets: iv.outlets, commercialStory: iv.commercialStory, impactStory: iv.impactStory,
  }));
}

export const AUDIENCE_WORDS = { advocates: 'Advocates', middle: 'The persuadable middle', skeptics: 'Skeptics', insiders: 'Investors and regulators', none: 'No clear audience' };
export const FRAME_WORDS = { obligation: 'Obligation', complexity: 'Complexity', compromise: 'Compromise', innovation: 'Innovation', exploration: 'Exploration', integrity: 'Integrity', neutral: 'Neutral' };

// Refreshing a past assessment for the index (v5.12.0). The report keeps a
// snapshot of the scores taken before the refresh, so the assessor sees what
// moved: the whole scoring pass runs again, so a change can come from the
// index, from the current framework or from ordinary run-to-run variation.
const scored = (scores) => ATTRIBUTES.filter(a => typeof scores?.[a.id]?.score === 'number');

export function needsImpactRefresh(scores) {
  return !!scores && scored(scores).length > 0 && !scores.impactVoice;
}

export function scoreSnapshot(scores, at = new Date().toISOString()) {
  const attrs = Object.fromEntries(scored(scores).map(a => [a.id, scores[a.id].score]));
  const vals = Object.values(attrs);
  return {
    at,
    frameworkVersion: scores?.frameworkVersion || null,
    overall: vals.length ? Math.round(vals.reduce((t, v) => t + v, 0) / ATTRIBUTES.length) : null,
    attributes: attrs,
  };
}

export function impactRefreshDiff(scores) {
  const before = scores?.impactRefresh?.before;
  if (!before || !scores?.impactVoice) return null;
  const after = scoreSnapshot(scores, null);
  const attributes = ATTRIBUTES.map(a => {
    const b = before.attributes?.[a.id] ?? null;
    const n = after.attributes[a.id] ?? null;
    return { id: a.id, name: a.name, before: b, after: n,
      change: b != null && n != null ? n - b : null,
      fromIndex: scores[a.id]?.impactVoiceApplied ?? 0 };
  });
  return {
    at: scores.impactRefresh.at,
    frameworkBefore: before.frameworkVersion,
    frameworkAfter: scores.frameworkVersion || null,
    overall: { before: before.overall, after: after.overall,
      change: before.overall != null && after.overall != null ? after.overall - before.overall : null },
    grade: scores.impactVoice.grade ?? gradeOf(scores.impactVoice.index),
    attributes,
  };
}
