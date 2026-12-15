// Corporate Brand & Communications Audit (v5.9.0): the website copy audit,
// run by ChatGPT, as part of the website evaluation.
//
// Two stages, for coverage and for consistency:
//  1. Discovery (copyAuditClient.js): the homepage's own links and the
//     sitemap, sorted into twelve website areas; the pages that carry the
//     brand narrative are read in full. Areas that do not exist are recorded
//     as gaps, never guessed at.
//  2. Assessment (api/copy-audit.js): the extracted pages go to ChatGPT with
//     one standard brief and one JSON schema, so every brand is scored on the
//     same twelve dimensions (1 to 10) and audits can be compared over time.
//     Web search adds competitors, LinkedIn and media, kept in a separate
//     external reputation section: what the company says about itself is not
//     mixed with what others say about it.
//
// This module is pure: areas, the selection, the brief, the schema, the
// parser, and the texts that feed the Compass scoring and the reports.

export const AUDIT_VERSION = 'CBCA-1';

// The website areas a corporate narrative lives in, with what each shows.
export const AREAS = [
  { id: 'home', label: 'Homepage', why: 'Core proposition, positioning, first impression', quota: 1 },
  { id: 'about', label: 'About / who we are', why: 'Corporate identity, purpose, differentiation', quota: 2, re: /\b(about|about-us|who-we-are|our-story|our-company|company|history|overview)\b/ },
  { id: 'purpose', label: 'Purpose, mission and values', why: 'Why the company exists, what it stands for', quota: 1, re: /\b(mission|purpose|vision|values|culture|why-we-exist|what-we-believe)\b/ },
  { id: 'solutions', label: 'What we do / solutions', why: 'Capabilities, value proposition, customer relevance', quota: 2, re: /\b(solutions?|capabilit\w*|what-we-do|services?|expertise|offerings?|platform|how-it-works|technology|approach)\b/ },
  { id: 'products', label: 'Products and services', why: 'Benefits, competitive differentiation', quota: 2, re: /\b(products?|portfolio|brands?|catalog)\b/ },
  { id: 'industries', label: 'Industries and markets', why: 'Audience relevance, sector-specific messaging', quota: 2, re: /\b(industr\w*|markets?|sectors?|segments?|who-we-serve|applications?)\b/ },
  { id: 'insights', label: 'News, insights and resources', why: 'Thought leadership, expertise, reputation', quota: 2, re: /\b(news|insights?|resources?|blog|press|newsroom|media|thought-leadership|perspectives?|articles?|reports?|research)\b/ },
  { id: 'sustainability', label: 'Sustainability and impact', why: 'Authenticity, evidence, responsibility', quota: 1, re: /\b(sustainab\w*|esg|impact|responsib\w*|climate|environment\w*|net-zero)\b/ },
  { id: 'leadership', label: 'Leadership', why: 'Experience, expertise, visibility, credibility', quota: 1, re: /\b(leadership|management|executives?|board|team|our-people)\b/ },
  { id: 'careers', label: 'Careers', why: 'Employer brand, culture, employee proposition', quota: 1, re: /\b(careers?|jobs|join-us|work-with-us|life-at|working-here)\b/ },
  { id: 'investors', label: 'Investor relations', why: 'Corporate strategy, financial narrative, value creation', quota: 1, re: /\b(investors?|investor-relations|shareholders?|financials?|annual-report|ir)\b/ },
  { id: 'cases', label: 'Case studies and customers', why: 'Evidence, customer outcomes, trust and proof', quota: 2, re: /\b(case-stud\w*|case-studies|customers?|success-stories|clients?|testimonials?|references?|customer-stories)\b/ },
];
// Matched in this order, so "customer-stories" is a case study, not news.
const MATCH_ORDER = ['investors', 'careers', 'cases', 'sustainability', 'leadership', 'purpose', 'insights', 'industries', 'products', 'solutions', 'about'];
const SKIP = /\/(contact|login|log-in|sign-?in|sign-?up|account|cart|checkout|privacy|terms|legal|cookies?|search|tag|tags|category|categories|author|wp-|feed|sitemap|accessibility|imprint|disclaimer|unsubscribe|thank-you|404)(\/|$)|\.(pdf|jpe?g|png|gif|svg|webp|zip|docx?|xlsx?|pptx?|mp4|xml)$/i;
export const MAX_PAGES = 18;

const hostKey = (h) => String(h || '').toLowerCase().replace(/^www\./, '');
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Which area an address (and its link text, when known) belongs to.
export function areaOf(url, text = '') {
  let u;
  try { u = new URL(url); } catch { return null; }
  const path = u.pathname.toLowerCase().replace(/\/$/, '');
  if (!path) return 'home';
  if (SKIP.test(path)) return null;
  const segs = path.split('/').filter(Boolean);
  // A language prefix (/en, /en-us) is not part of the address's meaning.
  if (/^[a-z]{2}(-[a-z]{2})?$/.test(segs[0] || '')) segs.shift();
  if (!segs.length) return 'home';
  const hay = `${segs.slice(0, 2).join(' ')} ${slugOf(text)}`;
  for (const id of MATCH_ORDER) {
    const a = AREAS.find(x => x.id === id);
    if (a.re.test(hay.replace(/[-_]/g, '-'))) return id;
  }
  return null;
}

// Picks the pages to read: within each area's quota, the shallowest address
// (an area's own index page) first; in news and case studies, one item page
// besides the index, so the audit reads actual thought leadership and proof.
export function pickPages(homeUrl, links = [], sitemap = [], { max = MAX_PAGES } = {}) {
  let home;
  try { home = new URL(homeUrl); } catch { return []; }
  const cands = new Map();
  const add = (raw, text = '', from = 'link') => {
    let u;
    try { u = new URL(raw, home); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || hostKey(u.hostname) !== hostKey(home.hostname)) return;
    const url = `${u.origin}${u.pathname.replace(/\/$/, '')}`;
    if (url === `${home.origin}${home.pathname.replace(/\/$/, '')}`) return;
    const area = areaOf(url, text);
    if (!area || area === 'home') return;
    const depth = u.pathname.split('/').filter(Boolean).length;
    const prev = cands.get(url);
    if (!prev || (text && !prev.text)) cands.set(url, { url, area, depth, text: String(text || ''), from: prev ? 'both' : from });
  };
  links.forEach(l => add(l.url, l.text, 'link'));
  sitemap.forEach(u => add(u, '', 'sitemap'));
  const chosen = [];
  for (const a of AREAS.filter(x => x.id !== 'home')) {
    const inArea = [...cands.values()].filter(c => c.area === a.id)
      // Linked from the homepage beats sitemap-only; shallow beats deep.
      .sort((x, y) => (x.from === 'sitemap') - (y.from === 'sitemap') || x.depth - y.depth || x.url.length - y.url.length);
    if (!inArea.length) continue;
    const take = [inArea[0]];
    if (a.quota > 1) {
      const item = ['insights', 'cases'].includes(a.id) ? inArea.find(c => c.depth > inArea[0].depth && c.url.startsWith(inArea[0].url)) || inArea.find(c => c.depth > inArea[0].depth) : inArea[1];
      if (item && item !== inArea[0]) take.push(item);
    }
    chosen.push(...take.slice(0, a.quota));
  }
  return chosen.slice(0, max);
}

// ── The assessment ──
export const DIMENSIONS = [
  { id: 'positioning', label: 'Brand understanding and positioning', attrs: ['AWARE', 'COGENT'] },
  { id: 'writing', label: 'Writing quality', attrs: ['ATTENTIVE'] },
  { id: 'narrative', label: 'Compelling narrative', attrs: ['SENTIENT', 'VISIONARY'] },
  { id: 'audience', label: 'Audience relevance', attrs: ['AWARE'] },
  { id: 'differentiation', label: 'Differentiation', attrs: ['AWAKE'] },
  { id: 'trust', label: 'Trust building', attrs: ['REFLECTIVE'] },
  { id: 'credibility', label: 'Credibility', attrs: ['INTENTIONAL'] },
  { id: 'reputation', label: 'Reputation building', attrs: ['INTENTIONAL', 'AWAKE'] },
  { id: 'contemporary', label: 'Contemporary relevance', attrs: ['AWAKE', 'VISIONARY'] },
  { id: 'authenticity', label: 'Authenticity', attrs: ['REFLECTIVE'] },
  { id: 'coherence', label: 'Message coherence', attrs: ['ATTENTIVE', 'COGENT'] },
  { id: 'thought_leadership', label: 'Thought leadership', attrs: ['AWAKE', 'INTENTIONAL'] },
];
const DIM_IDS = DIMENSIONS.map(d => d.id);

export function auditBrief({ brand, url, sector = '', pages = [], missing = [], date = new Date() }) {
  const material = pages.map((p, i) => `=== PAGE ${i + 1}: ${p.url} (area: ${p.areaLabel || p.area}) ===\n${p.text}`).join('\n\n');
  return `# Corporate Brand & Communications Audit (${AUDIT_VERSION})

Company: ${brand}
Website: ${url}
Sector: ${sector || 'not given; infer it from the site'}
Assessment date: ${date.toISOString().slice(0, 10)}

You are a senior brand strategist, corporate communications consultant and experienced B2B marketing strategist. Evaluate how effectively this company's website communicates its identity, value, relevance, credibility and reputation to its key audiences, and whether it is doing its job as a strategic brand and communications asset. Be analytical, critical, commercially minded and objective. Do not simply describe what the company says about itself. Be candid: no generic praise, no generic recommendations.

## The material
Stage 1 has already discovered and read the website. The ${pages.length} pages below are the actual copy of the pages that carry the corporate narrative, sorted into website areas. Evaluate this copy; it is the website assessment's evidence. Do not assume what a page you were not given contains.${missing.length ? `\nAreas the discovery could not find on the site: ${missing.join('; ')}. Treat these as possible gaps, and note that absence on the website is not proof the company lacks the capability.` : ''}

## External research (web search), kept separate
Use web search only for: 3 to 5 relevant competitors or sector peers and how their positioning differs; the company's LinkedIn presence; recent media coverage, independent recognition, awards and credentials; leadership visibility. Report this in the "external" and "competitors" fields only. Keep what the company says about itself (the website) separate from what the wider world says about it. Cite URLs for external claims.

## The framework
Score each of the 12 dimensions from 1 to 10, with this calibration. 1 to 2: very weak, significant deficiencies. 3 to 4: below average, generic, incomplete or ineffective. 5 to 6: competent, functional with meaningful opportunities. 7 to 8: strong, effective, credible and reasonably distinctive. 9 to 10: exceptional, highly compelling, differentiated and persuasive. Do not inflate a score because the site is well designed or well maintained.
1. positioning: is it immediately clear what the company does, for whom, what problem it solves, its role in the industry, and why it matters? Identify the central brand proposition.
2. writing: clarity, precision, structure, headlines, active language, jargon and buzzwords, ideas versus adjectives, memorability. Quote short passages.
3. narrative: a coherent corporate story connecting history, expertise, purpose, capabilities and ambition, a distinctive point of view, an emotional or intellectual connection.
4. audience: how well the messaging addresses customers, investors, employees, partners, regulators, media and communities, from their perspective rather than the company's.
5. differentiation: genuinely distinctive claims, a defensible advantage, why choose it over alternatives; leader, innovator, follower or conventional participant.
6. trust: demonstrated reliability and integrity, transparency, accountability, consistency between ambition and evidence.
7. credibility: having the expertise: evidence, experience, proof points, measurable results.
8. reputation: being recognized and respected by others: third-party endorsement and validation as the website presents it.
9. contemporary: a sophisticated understanding of the issues shaping the sector (AI, sustainability, regulation, customer expectations, talent, supply chains), and how its capabilities help, or only fashionable references.
10. authenticity: tone true to the business, believable ambition, human rather than corporate, a recognizable personality.
11. coherence: consistent positioning, tone and architecture; pages that reinforce rather than contradict each other.
12. thought_leadership: original perspectives, research and data, visible executives, content tied to the corporate narrative.
Assess credibility, trust and reputation separately.
Also judge commercial effectiveness: does the site make the company easier to understand and buy from, give prospective customers confidence, attract investors and partners, help recruit, and support differentiation and consideration?

## Rules
Quotes must be copied exactly from the material, with the page URL. Distinguish observed facts, analytical judgments and recommendations. Do not invent capabilities, credentials, performance claims or customer results, including in the illustrative copy. If information is missing, say so. US English. No em dashes or en dashes.

## The website material
${material}`;
}

// The structured output: every audit has this shape, so audits compare.
const str = { type: 'string' };
const strArr = { type: 'array', items: str };
const obj = (props) => ({ type: 'object', additionalProperties: false, properties: props, required: Object.keys(props) });
export const AUDIT_SCHEMA = obj({
  summary: str,
  centralProposition: str,
  propositionVerdict: str,
  scores: { type: 'array', items: obj({ id: { type: 'string', enum: DIM_IDS }, score: { type: 'integer' }, rationale: str, evidence: { type: 'array', items: obj({ quote: str, url: str }) } }) },
  strongest: { type: 'array', items: { type: 'string', enum: DIM_IDS } },
  weakest: { type: 'array', items: { type: 'string', enum: DIM_IDS } },
  personality: obj({ current: str, recommended: str }),
  audiences: { type: 'array', items: obj({ audience: str, needs: str, answered: { type: 'string', enum: ['yes', 'partly', 'no'] }, missing: str }) },
  commercial: { type: 'array', items: obj({ question: str, verdict: { type: 'string', enum: ['strong', 'mixed', 'weak'] }, note: str }) },
  competitors: { type: 'array', items: obj({ name: str, positioning: str, contrast: str, url: str }) },
  pages: { type: 'array', items: obj({ url: str, area: str, verdict: str }) },
  gaps: strArr,
  recommendations: { type: 'array', items: obj({ title: str, type: { type: 'string', enum: ['strategic', 'copy'] }, impact: { type: 'string', enum: ['high', 'medium', 'low'] }, detail: str }) },
  positioning: obj({ territory: str, valueProposition: str, narrative: str, purpose: str, messages: strArr, proofPoints: strArr, themes: strArr }),
  copy: { type: 'array', items: obj({ kind: { type: 'string', enum: ['homepage', 'positioning', 'valueProposition', 'rewrite'] }, original: str, proposed: str, why: str }) },
  external: obj({ summary: str, linkedin: str, media: str, recognition: str, sources: { type: 'array', items: obj({ title: str, url: str }) } }),
  limitations: strArr,
  conclusion: str,
});

const clip = (s, n) => String(s ?? '').replace(/[—–]/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9% ]+/g, ' ').replace(/\s+/g, ' ').trim();

// The model's JSON, checked: every dimension present once, scores 1 to 10,
// quotes kept only when they are in the pages read.
export function normalizeAudit(raw, { pages = [] } = {}) {
  let j = raw;
  if (typeof raw === 'string') { try { j = JSON.parse(raw); } catch { const a = raw.indexOf('{'); const b = raw.lastIndexOf('}'); try { j = JSON.parse(raw.slice(a, b + 1)); } catch { return null; } } }
  if (!j || !Array.isArray(j.scores)) return null;
  const hay = norm(pages.map(p => p.text).join(' '));
  const byId = Object.fromEntries(j.scores.map(s => [s.id, s]));
  const scores = DIMENSIONS.map(d => {
    const s = byId[d.id] || {};
    const n = Math.round(Number(s.score));
    return {
      id: d.id, label: d.label,
      score: Number.isFinite(n) ? Math.max(1, Math.min(10, n)) : null,
      rationale: clip(s.rationale, 900),
      evidence: (Array.isArray(s.evidence) ? s.evidence : []).map(e => ({ quote: clip(e?.quote, 300), url: clip(e?.url, 300) }))
        .filter(e => e.quote.length >= 6 && (!hay || hay.includes(norm(e.quote)))).slice(0, 3),
    };
  });
  if (scores.filter(s => s.score != null).length < 10) return null;
  const valid = scores.filter(s => s.score != null);
  const overall = Math.round((valid.reduce((a, s) => a + s.score, 0) / valid.length) * 10) / 10;
  const ids = (xs) => (Array.isArray(xs) ? xs.filter(x => DIM_IDS.includes(x)) : []).slice(0, 3);
  const sortedIds = [...valid].sort((a, b) => b.score - a.score).map(s => s.id);
  const list = (xs, n, f) => (Array.isArray(xs) ? xs : []).slice(0, n).map(f);
  return {
    version: AUDIT_VERSION,
    overall,
    summary: clip(j.summary, 1500),
    centralProposition: clip(j.centralProposition, 400),
    propositionVerdict: clip(j.propositionVerdict, 700),
    scores,
    strongest: ids(j.strongest).length ? ids(j.strongest) : sortedIds.slice(0, 3),
    weakest: ids(j.weakest).length ? ids(j.weakest) : sortedIds.slice(-3).reverse(),
    personality: { current: clip(j.personality?.current, 400), recommended: clip(j.personality?.recommended, 400) },
    audiences: list(j.audiences, 8, a => ({ audience: clip(a.audience, 80), needs: clip(a.needs, 300), answered: ['yes', 'partly', 'no'].includes(a.answered) ? a.answered : 'partly', missing: clip(a.missing, 300) })),
    commercial: list(j.commercial, 6, c => ({ question: clip(c.question, 160), verdict: ['strong', 'mixed', 'weak'].includes(c.verdict) ? c.verdict : 'mixed', note: clip(c.note, 300) })),
    competitors: list(j.competitors, 5, c => ({ name: clip(c.name, 80), positioning: clip(c.positioning, 300), contrast: clip(c.contrast, 300), url: clip(c.url, 200) })).filter(c => c.name),
    pages: list(j.pages, 24, p => ({ url: clip(p.url, 300), area: clip(p.area, 60), verdict: clip(p.verdict, 500) })).filter(p => p.url),
    gaps: list(j.gaps, 10, g => clip(g, 300)).filter(Boolean),
    recommendations: list(j.recommendations, 7, r => ({ title: clip(r.title, 120), type: r.type === 'copy' ? 'copy' : 'strategic', impact: ['high', 'medium', 'low'].includes(r.impact) ? r.impact : 'medium', detail: clip(r.detail, 700) })).filter(r => r.title),
    positioning: {
      territory: clip(j.positioning?.territory, 500), valueProposition: clip(j.positioning?.valueProposition, 500), narrative: clip(j.positioning?.narrative, 900), purpose: clip(j.positioning?.purpose, 300),
      messages: list(j.positioning?.messages, 6, m => clip(m, 250)).filter(Boolean), proofPoints: list(j.positioning?.proofPoints, 8, m => clip(m, 250)).filter(Boolean), themes: list(j.positioning?.themes, 6, m => clip(m, 150)).filter(Boolean),
    },
    copy: list(j.copy, 8, c => ({ kind: ['homepage', 'positioning', 'valueProposition', 'rewrite'].includes(c.kind) ? c.kind : 'rewrite', original: clip(c.original, 600), proposed: clip(c.proposed, 600), why: clip(c.why, 400) })).filter(c => c.proposed),
    external: { summary: clip(j.external?.summary, 900), linkedin: clip(j.external?.linkedin, 500), media: clip(j.external?.media, 600), recognition: clip(j.external?.recognition, 500), sources: list(j.external?.sources, 12, x => ({ title: clip(x.title, 140), url: clip(x.url, 300) })).filter(x => /^https?:\/\//.test(x.url)) },
    limitations: list(j.limitations, 8, x => clip(x, 300)).filter(Boolean),
    conclusion: clip(j.conclusion, 1200),
  };
}

export const COPY_KIND_WORDS = { homepage: 'Homepage headline and introduction', positioning: 'Positioning statement', valueProposition: 'Value proposition', rewrite: 'Rewrite' };
export const scoreWord = (n) => (n == null ? 'Not scored' : n <= 2 ? 'Very weak' : n <= 4 ? 'Below average' : n <= 6 ? 'Competent' : n <= 8 ? 'Strong' : 'Exceptional');
const labelOf = (id) => DIMENSIONS.find(d => d.id === id)?.label || id;

// What the Compass scoring reads (website section).
export function auditPromptBlock(a) {
  if (!a) return '';
  return `WEBSITE COPY AND COMMUNICATIONS AUDIT (${a.version}, by ChatGPT over ${a.pagesRead || 'the'} pages of the site, scored 1 to 10; a separate, standardized read of the same website):
Overall ${a.overall}/10. ${a.scores.map(s => `${s.label} ${s.score ?? '-'}`).join('; ')}.
Strongest: ${a.strongest.map(labelOf).join(', ')}. Weakest: ${a.weakest.map(labelOf).join(', ')}.
Central proposition: ${a.centralProposition} ${a.propositionVerdict}
Summary: ${a.summary}
${a.gaps.length ? `Gaps: ${a.gaps.slice(0, 5).join(' ')}\n` : ''}How to use it: each dimension informs these attributes. ${DIMENSIONS.map(d => `${d.label} -> ${d.attrs.join('/')}`).join('; ')}. A dimension at 7 or more is evidence for the strong signals of its attributes, 5 to 6 for moderate, 4 or less for weak. Weigh it with the other website evidence and count each finding once. The audit's external reputation section is not website evidence: use it only where it agrees with the external sources already given.`;
}

// The audit as plain text for the record and the report draft.
export function auditText(a) {
  if (!a) return '';
  return [`Corporate brand and communications audit (${a.version}): overall ${a.overall}/10.`, a.summary,
    `Scores: ${a.scores.map(s => `${s.label} ${s.score ?? '-'}`).join('; ')}.`,
    `Central proposition: ${a.centralProposition}`,
    a.recommendations.length ? `Top recommendations: ${a.recommendations.slice(0, 5).map(r => r.title).join('; ')}.` : '',
  ].filter(Boolean).join('\n');
}

// What the client may see (the same fields; nothing internal is held here).
export const clientCopyAudit = (a) => (a?.scores ? { ...a } : null);
