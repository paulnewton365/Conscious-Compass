// Outside-in evidence (v4.27.0).
//
// Four automated reads that look at the brand from outside its own
// channels, each with a visual in the report:
//
// 1. AI readiness (website step): whether the site lets AI search engines
//    in (robots.txt), offers llms.txt, describes itself in structured data,
//    and keeps a fresh sitemap. Evidence for COGENT and ATTENTIVE.
// 2. Purpose over time (website step): the homepage and about page from the
//    Internet Archive one, two and three years ago, read for the purpose
//    each time. Evidence for VISIONARY and REFLECTIVE.
// 3. Third-party proof (earned step): public registries of commitments
//    (SBTi, CDP, B Corp, UN Global Compact and others) and any regulator
//    actions, lawsuits or NGO criticism. A Perplexity audit. Evidence for
//    VISIONARY, REFLECTIVE and INTENTIONAL.
// 4. Category visibility (AI reputation step): unbranded questions a buyer
//    would ask, through Google (page one and the AI Overview) and AI engines
//    (ChatGPT, Perplexity, Grok, Claude), counting how often the brand and its Setup
//    competitors appear. Evidence for AWAKE and COGENT.
//
// This module holds the pure parts: parsing, matching, scoring, the texts
// the analyses read, the blocks final scoring reads, and what the client
// report may show.

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const tidy = (s, n) => clip(String(s ?? '').replace(/[—–]/g, '-'), n);
export const hostOf = (url) => {
  try { return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
};
export const originOf = (url) => {
  try { const u = new URL(/^https?:/i.test(url) ? url : `https://${url}`); return `${u.protocol}//${u.host}`; } catch { return ''; }
};

// ══ 1. AI readiness ══════════════════════════════════════════════

// The crawlers that decide whether a brand can appear in AI answers. Search
// crawlers fetch pages to answer questions now; training crawlers gather
// pages for future models. Blocking a search crawler removes the brand from
// that engine's answers; blocking a training crawler does not.
export const AI_CRAWLERS = [
  { agent: 'Googlebot', engine: 'Google Search and AI Overviews', use: 'search' },
  { agent: 'Bingbot', engine: 'Bing and Microsoft Copilot', use: 'search' },
  { agent: 'OAI-SearchBot', engine: 'ChatGPT search', use: 'search' },
  { agent: 'ChatGPT-User', engine: 'ChatGPT browsing', use: 'search' },
  { agent: 'PerplexityBot', engine: 'Perplexity', use: 'search' },
  { agent: 'Claude-SearchBot', engine: 'Claude search', use: 'search' },
  { agent: 'Claude-User', engine: 'Claude browsing', use: 'search' },
  { agent: 'GPTBot', engine: 'OpenAI model training', use: 'training' },
  { agent: 'ClaudeBot', engine: 'Anthropic model training', use: 'training' },
  { agent: 'Google-Extended', engine: 'Gemini training and grounding', use: 'training' },
  { agent: 'Applebot-Extended', engine: 'Apple Intelligence training', use: 'training' },
  { agent: 'CCBot', engine: 'Common Crawl (used to train many models)', use: 'training' },
];

// robots.txt as groups of user agents and their rules.
export function parseRobots(text) {
  const groups = [];
  const sitemaps = [];
  let cur = null;
  let lastWasAgent = false;
  String(text || '').split(/\r?\n/).forEach(raw => {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) return;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) return;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === 'sitemap') { if (val) sitemaps.push(val); return; }
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      return;
    }
    lastWasAgent = false;
    if (!cur) return;
    if (key === 'disallow' || key === 'allow') cur.rules.push({ type: key, path: val });
  });
  return { groups, sitemaps };
}

// Whether one crawler may read the site's homepage: blocked (the whole site
// is disallowed), limited (some paths are), or allowed. The crawler's own
// group wins over the * group, as crawlers read them.
export function crawlerAccess(robots, agent) {
  const a = agent.toLowerCase();
  const own = robots.groups.filter(g => g.agents.some(x => x === a || (x !== '*' && a.startsWith(x))));
  const groups = own.length ? own : robots.groups.filter(g => g.agents.includes('*'));
  const rules = groups.flatMap(g => g.rules);
  const all = rules.some(r => r.type === 'disallow' && (r.path === '/' || r.path === '/*'));
  const allowRoot = rules.some(r => r.type === 'allow' && (r.path === '/' || r.path === '/*' || r.path === '/$'));
  if (all && !allowRoot) return { status: 'blocked', specific: own.length > 0 };
  if (rules.some(r => r.type === 'disallow' && r.path && r.path !== '/')) return { status: 'limited', specific: own.length > 0 };
  return { status: 'allowed', specific: own.length > 0 };
}

// The JSON-LD types a page declares, with the organization's sameAs links.
export function structuredData(html) {
  const types = new Set();
  let sameAs = 0;
  let orgName = '';
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  const walk = (node) => {
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (!node || typeof node !== 'object') return;
    const t = node['@type'];
    (Array.isArray(t) ? t : t ? [t] : []).forEach(x => types.add(String(x)));
    if (/Organization|Corporation|LocalBusiness/.test(String(t)) ) {
      if (Array.isArray(node.sameAs)) sameAs = Math.max(sameAs, node.sameAs.length);
      if (node.name && !orgName) orgName = String(node.name).slice(0, 120);
    }
    if (node['@graph']) walk(node['@graph']);
    Object.values(node).forEach(v => { if (v && typeof v === 'object') walk(v); });
  };
  while ((m = re.exec(String(html || '')))) {
    try { walk(JSON.parse(m[1].trim())); } catch { /* a broken block is skipped */ }
  }
  const has = (rx) => [...types].some(t => rx.test(t));
  return {
    types: [...types].slice(0, 20),
    organization: has(/Organization|Corporation|LocalBusiness/),
    website: has(/^WebSite$/),
    offerings: has(/Product|Service|Offer|SoftwareApplication/),
    faq: has(/FAQPage|QAPage/),
    articles: has(/Article|BlogPosting|NewsArticle|Report/),
    sameAs,
    orgName,
    metaDescription: /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i.test(String(html || '')),
    openGraph: /<meta[^>]+property=["']og:(title|description)["']/i.test(String(html || '')),
  };
}

// The newest <lastmod> in a sitemap, and how many URLs it lists.
export function sitemapFreshness(xml, now = Date.now()) {
  const t = String(xml || '');
  if (!/<(urlset|sitemapindex)/i.test(t)) return null;
  const dates = [...t.matchAll(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/gi)].map(x => Date.parse(x[1])).filter(Number.isFinite);
  const newest = dates.length ? Math.max(...dates) : null;
  return {
    urls: (t.match(/<loc>/gi) || []).length,
    index: /<sitemapindex/i.test(t),
    newest: newest ? new Date(newest).toISOString().slice(0, 10) : null,
    daysSince: newest ? Math.max(0, Math.round((now - newest) / 86400000)) : null,
  };
}

// The check, from what the endpoint fetched. Every item is pass, warn or
// fail, with a plain reason; the score is the share of points earned.
export function readinessChecks({ robots = null, robotsStatus = null, llms = null, html = '', sitemap = null } = {}, now = Date.now()) {
  const parsed = parseRobots(robots || '');
  const crawlers = AI_CRAWLERS.map(c => ({ ...c, ...(robots != null ? crawlerAccess(parsed, c.agent) : { status: 'unknown', specific: false }) }));
  const sd = structuredData(html);
  const sm = sitemap ? sitemapFreshness(sitemap, now) : null;
  const searchBlocked = crawlers.filter(c => c.use === 'search' && c.status === 'blocked');
  const trainingBlocked = crawlers.filter(c => c.use === 'training' && c.status === 'blocked');
  const items = [
    {
      id: 'search', label: 'AI search crawlers can read the site', weight: 3,
      status: robots == null ? 'warn' : searchBlocked.length ? 'fail' : 'pass',
      detail: robots == null ? `robots.txt could not be read${robotsStatus ? ` (HTTP ${robotsStatus})` : ''}, so access is assumed but not confirmed.`
        : searchBlocked.length ? `Blocked: ${searchBlocked.map(c => `${c.agent} (${c.engine})`).join(', ')}. The brand cannot appear in those engines' answers from its own site.`
        : 'Every AI search crawler checked may read the site.',
    },
    {
      id: 'training', label: 'Training crawlers', weight: 1,
      status: trainingBlocked.length >= 3 ? 'warn' : 'pass',
      detail: trainingBlocked.length ? `Blocked: ${trainingBlocked.map(c => c.agent).join(', ')}. A choice, not an error: future models learn less about the brand from its own words.` : 'Not blocked: future models can learn about the brand from its own site.',
    },
    {
      id: 'organization', label: 'Says who the brand is in structured data', weight: 2,
      status: sd.organization ? (sd.sameAs >= 2 ? 'pass' : 'warn') : 'fail',
      detail: sd.organization ? `Organization markup${sd.orgName ? ` for "${sd.orgName}"` : ''}, with ${sd.sameAs} linked profile${sd.sameAs === 1 ? '' : 's'} (sameAs)${sd.sameAs < 2 ? ': link the official social profiles and Wikipedia so engines connect them' : ''}.` : 'No Organization markup on the homepage: AI engines and Google have to guess who the brand is.',
    },
    {
      id: 'offerings', label: 'Describes what it offers or answers', weight: 1,
      status: sd.offerings || sd.faq ? 'pass' : 'warn',
      detail: sd.offerings || sd.faq ? `Declares ${[sd.offerings && 'products or services', sd.faq && 'FAQs'].filter(Boolean).join(' and ')} in structured data.` : 'No product, service or FAQ markup on the homepage.',
    },
    {
      id: 'llms', label: 'Offers an llms.txt guide for AI engines', weight: 1,
      status: llms ? 'pass' : 'warn',
      detail: llms ? `llms.txt found (${llms.length.toLocaleString('en-US')} characters).` : 'No llms.txt. It is a young convention, but an easy way to point AI engines at the pages that matter.',
    },
    {
      id: 'sitemap', label: 'Keeps a fresh sitemap', weight: 1,
      status: !sm ? 'warn' : sm.daysSince == null ? 'warn' : sm.daysSince <= 90 ? 'pass' : 'warn',
      detail: !sm ? 'No sitemap found at the address robots.txt gives or at /sitemap.xml.' : sm.daysSince == null ? `Sitemap found${sm.urls ? ` (${sm.urls} ${sm.urls === 1 ? 'entry' : 'entries'})` : ''}, without update dates.` : `Sitemap last updated ${sm.newest} (${sm.daysSince} days ago)${sm.urls ? `, ${sm.urls} ${sm.urls === 1 ? 'entry' : 'entries'}` : ''}.`,
    },
    {
      id: 'meta', label: 'Clear page description for previews and answers', weight: 1,
      status: sd.metaDescription && sd.openGraph ? 'pass' : sd.metaDescription || sd.openGraph ? 'warn' : 'fail',
      detail: [sd.metaDescription ? 'Meta description present' : 'No meta description', sd.openGraph ? 'Open Graph tags present' : 'no Open Graph tags'].join('; ') + '.',
    },
  ];
  const pts = { pass: 1, warn: 0.5, fail: 0 };
  const total = items.reduce((s, i) => s + i.weight, 0);
  const score = Math.round((items.reduce((s, i) => s + i.weight * (pts[i.status] ?? 0), 0) / total) * 100);
  return { score, items, crawlers, structured: sd, sitemap: sm, robotsFound: robots != null, llmsFound: !!llms };
}

export function readinessText(r, { url = '' } = {}) {
  if (!r) return '';
  const mark = { pass: 'Pass', warn: 'Check', fail: 'Fail' };
  return [
    `[API Data] AI readiness, read from ${hostOf(url) || 'the site'}'s robots.txt, llms.txt, homepage and sitemap. Score ${r.score}/100.`,
    '',
    ...r.items.map(i => `- ${mark[i.status]}: ${i.label}. ${i.detail}`),
    '',
    'CRAWLERS',
    ...r.crawlers.map(c => `- ${c.agent} (${c.engine}, ${c.use}): ${c.status}`),
  ].join('\n');
}

export function readinessPromptBlock(r) {
  if (!r) return '';
  const fails = r.items.filter(i => i.status !== 'pass');
  return `AI READINESS (measured from the site's own files): ${r.score}/100. ${fails.length ? `Gaps: ${fails.map(i => `${i.label.toLowerCase()} (${i.status === 'fail' ? 'fail' : 'check'}): ${clip(i.detail, 160)}`).join(' ')}` : 'No gaps found.'}
Use it for COGENT (does the brand understand how people now find it?) and ATTENTIVE (care in the details that decide whether AI engines can read and describe it). A blocked AI search crawler is a significant finding: the brand cannot appear in that engine's answers from its own site. Count it once with the website analysis.`;
}

// ══ 2. Purpose over time ══════════════════════════════════════════

export const waybackStamp = (date) => date.toISOString().slice(0, 10).replace(/-/g, '');

// Links in raw HTML, resolved against the page's own address.
export function htmlLinks(html, base) {
  const out = [];
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    let url;
    try { url = new URL(m[1], base).toString(); } catch { continue; }
    url = url.replace(/^https?:\/\/web\.archive\.org\/web\/\d+(?:id_)?\//, '');
    out.push({ url, text: m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) });
  }
  return out;
}

export function htmlToReadable(html, max = 5000) {
  return String(html || '')
    .replace(/<(script|style|noscript|svg|nav|footer|header)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, max);
}

export function timelinePrompt({ brand, points }) {
  const blocks = points.map(p => `=== ${p.label.toUpperCase()} (${p.date || 'no snapshot'}) ===\n${p.text ? clip(p.text, 3500) : 'No archived copy was found.'}`).join('\n\n');
  return `You are reading ${tidy(brand, 120)}'s own website at four moments, from the Internet Archive and today, to see whether its stated purpose has held steady.

${blocks}

For each moment, find what the brand said it exists to do: its purpose, mission or reason for being, in its own words where possible (quote a short phrase), and the two or three themes it led with.
Then judge the whole: is the purpose steady (the same reason for being, perhaps reworded), evolving (a natural deepening or sharpening), shifting (a different reason for being, or chasing trends), or unclear (too little text to tell)?

Answer with one JSON object only:
{
  "points": [{ "label": "as given above", "purpose": "a short quote or close paraphrase", "themes": ["..."] }],
  "stability": "steady | evolving | shifting | unclear",
  "summary": "two sentences on what held and what changed",
  "changes": ["specific changes over the period, up to three"]
}
Base everything on the text above; where a moment has no text, say so in its purpose. Write in US English and do not use em dashes.`;
}

const STABILITY = ['steady', 'evolving', 'shifting', 'unclear'];
export const STABILITY_WORDS = { steady: 'Steady', evolving: 'Evolving', shifting: 'Shifting', unclear: 'Unclear' };
export function readJsonLoose(raw) {
  if (raw && typeof raw === 'object') return raw;
  const t = String(raw || '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  const body = a >= 0 && b > a ? t.slice(a, b + 1) : t;
  try { return JSON.parse(body); } catch { /* repaired below */ }
  // v5.6.3: a quote copied from a web page can carry a line break or tab into
  // a JSON string, which JSON does not allow. Between values they are only
  // spacing, so turning them all into spaces is safe.
  try { return JSON.parse(body.replace(/[\r\n\t]+/g, ' ')); } catch { return null; }
}
export function normalizeTimeline(raw, points = []) {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const read = Array.isArray(r.points) ? r.points : [];
  const out = {
    points: points.map((p, i) => {
      const x = read.find(q => String(q?.label || '').toLowerCase() === p.label.toLowerCase()) || read[i] || {};
      return { label: p.label, date: p.date || null, archived: p.archived || null, found: !!p.text, purpose: tidy(x.purpose, 240), themes: (Array.isArray(x.themes) ? x.themes : []).map(t => tidy(t, 60)).filter(Boolean).slice(0, 3) };
    }),
    stability: STABILITY.includes(r.stability) ? r.stability : 'unclear',
    summary: tidy(r.summary, 400),
    changes: (Array.isArray(r.changes) ? r.changes : []).map(c => tidy(c, 200)).filter(Boolean).slice(0, 3),
  };
  return out.points.some(p => p.found) ? out : null;
}

export function timelineText(t) {
  if (!t) return '';
  return [
    `[API Data] Purpose over time, from the Internet Archive. Stability: ${STABILITY_WORDS[t.stability]}. The reading of each moment is Claude's; check it.`,
    '',
    ...t.points.map(p => `- ${p.label}${p.date ? ` (${p.date})` : ''}: ${p.found ? `${p.purpose}${p.themes.length ? ` Themes: ${p.themes.join(', ')}.` : ''}` : 'no archived copy found.'}`),
    '',
    t.summary,
    ...t.changes.map(c => `- ${c}`),
  ].join('\n').trim();
}

export function timelinePromptBlock(t) {
  if (!t) return '';
  return `PURPOSE OVER TIME (the brand's own site from the Internet Archive, three years to today): ${STABILITY_WORDS[t.stability]}. ${t.summary}
${t.points.filter(p => p.found).map(p => `- ${p.label}: ${clip(p.purpose, 160)}`).join('\n')}
Use it for VISIONARY (a purpose that holds over time is a real one) and REFLECTIVE (consistency between what the brand says now and what it has said). A purpose that shifts with each trend is a finding; a natural evolution is not a fault. Count it once with the website analysis.`;
}

// ══ 3. Third-party proof ══════════════════════════════════════════

export const PROOF_REGISTRIES = [
  'Science Based Targets initiative (SBTi)', 'CDP', 'B Corp', 'UN Global Compact', 'RE100', 'The Climate Pledge',
  '1% for the Planet', 'EcoVadis (public mentions only)', 'Net Zero Asset Managers or similar sector alliances',
];

export function proofPrompt({ brand, url, context = '' }) {
  return `Find the outside evidence for ${tidy(brand, 120)}'s purpose, sustainability and responsibility claims${url ? ` (website ${tidy(url, 200)})` : ''}.
${context ? `\nWhat we know about the brand: ${tidy(context, 800)}\n` : ''}
1. Registries and commitments. Check each of these, and any other public registry of commitments that fits this brand's sector: ${PROOF_REGISTRIES.join('; ')}. For each, look the brand up on the registry's own site or a reliable report of it. Status: verified (listed with a validated or current status), committed (listed with a commitment not yet validated), lapsed (listed but expired, removed or failed), not_found (you looked and it is not listed), or not_relevant (the registry does not fit this kind of company). Give the detail (target, score, year) and the page link.
2. Certifications and standards that third parties grant: for example ISO 14001, ISO 50001, Energy Star, LEED, Fair Trade, Cradle to Cradle. Only ones you can find a page for.
3. Challenges: regulator actions or rulings on its claims (for example the FTC, the UK ASA or CMA, EU bodies), lawsuits about its claims or conduct, NGO criticism, and serious critical journalism, from the last five years. Give the date and the link. Do not include ordinary commercial disputes.
4. A short summary of how well outside evidence backs what the brand says, and a one-sentence verdict.

Never mark something verified or found without a page that shows it. If you cannot tell, say unclear in the detail and use not_found only when you looked. Write in US English; no em dashes.`;
}

const s = { type: 'string' };
const ob = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const PROOF_STATUS = ['verified', 'committed', 'lapsed', 'not_found', 'not_relevant'];
const CHALLENGE = ['regulator', 'lawsuit', 'ngo', 'journalism'];
export const PROOF_SCHEMA = ob({
  registries: { type: 'array', items: ob({ registry: s, status: { type: 'string', enum: PROOF_STATUS }, detail: s, url: s }) },
  certifications: { type: 'array', items: ob({ name: s, detail: s, url: s }) },
  challenges: { type: 'array', items: ob({ type: { type: 'string', enum: CHALLENGE }, summary: s, date: s, url: s }) },
  summary: s,
  verdict: s,
});

const link = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim().slice(0, 300) : '');
export function normalizeProof(raw) {
  const r = readJsonLoose(raw);
  if (!r) return null;
  const out = {
    registries: (Array.isArray(r.registries) ? r.registries : []).map(x => ({ registry: tidy(x?.registry, 100), status: PROOF_STATUS.includes(x?.status) ? x.status : 'not_found', detail: tidy(x?.detail, 240), url: link(x?.url) }))
      .filter(x => x.registry)
      // Verified or committed needs a page.
      .map(x => ((x.status === 'verified' || x.status === 'committed') && !x.url ? { ...x, status: 'not_found', detail: `${x.detail}${x.detail ? ' ' : ''}(No page was given, so it is not counted.)`.trim() } : x))
      .slice(0, 12),
    certifications: (Array.isArray(r.certifications) ? r.certifications : []).map(x => ({ name: tidy(x?.name, 80), detail: tidy(x?.detail, 200), url: link(x?.url) })).filter(x => x.name && x.url).slice(0, 8),
    challenges: (Array.isArray(r.challenges) ? r.challenges : []).map(x => ({ type: CHALLENGE.includes(x?.type) ? x.type : 'journalism', summary: tidy(x?.summary, 280), date: tidy(x?.date, 20), url: link(x?.url) })).filter(x => x.summary && x.url).slice(0, 8),
    summary: tidy(r.summary, 500),
    verdict: tidy(r.verdict, 240),
  };
  return out.registries.length || out.certifications.length || out.challenges.length || out.summary ? out : null;
}
export const PROOF_STATUS_WORDS = { verified: 'Verified', committed: 'Committed', lapsed: 'Lapsed', not_found: 'Not found', not_relevant: 'Not relevant' };
export const CHALLENGE_WORDS = { regulator: 'Regulator', lawsuit: 'Lawsuit', ngo: 'NGO', journalism: 'Journalism' };
export const proofCounts = (p) => ({
  proven: (p?.registries || []).filter(r => r.status === 'verified').length + (p?.certifications || []).length,
  committed: (p?.registries || []).filter(r => r.status === 'committed').length,
  challenges: (p?.challenges || []).length,
});

export function proofText(p, { ranAt = null } = {}) {
  if (!p) return '';
  return [
    `[Perplexity audit: third-party proof${ranAt ? `, run ${String(ranAt).slice(0, 10)}` : ''}. Check it and correct anything that is wrong.]`,
    '',
    p.verdict, p.summary,
    '', 'REGISTRIES',
    ...p.registries.filter(r => r.status !== 'not_relevant').map(r => `- ${r.registry}: ${PROOF_STATUS_WORDS[r.status]}.${r.detail ? ` ${r.detail}` : ''}${r.url ? ` ${r.url}` : ''}`),
    ...(p.certifications.length ? ['', 'CERTIFICATIONS', ...p.certifications.map(c => `- ${c.name}: ${c.detail} ${c.url}`)] : []),
    '', 'CHALLENGES',
    ...(p.challenges.length ? p.challenges.map(c => `- ${CHALLENGE_WORDS[c.type]}${c.date ? `, ${c.date}` : ''}: ${c.summary} ${c.url}`) : ['- None found.']),
  ].join('\n').trim();
}

export function proofPromptBlock(p) {
  if (!p) return '';
  const c = proofCounts(p);
  return `THIRD-PARTY PROOF (Perplexity search of public registries, certifications and challenges, checked by the assessor): ${p.verdict}
Registries: ${p.registries.filter(r => r.status !== 'not_relevant').map(r => `${r.registry} ${PROOF_STATUS_WORDS[r.status].toLowerCase()}`).join('; ') || 'none relevant'}. Certifications: ${p.certifications.map(x => x.name).join(', ') || 'none found'}. Challenges: ${p.challenges.length ? p.challenges.map(x => `${CHALLENGE_WORDS[x.type]}${x.date ? ` (${x.date})` : ''}: ${clip(x.summary, 120)}`).join('; ') : 'none found'}.
${c.proven} independently verified, ${c.committed} committed, ${c.challenges} challenge${c.challenges === 1 ? '' : 's'}.
Use it for VISIONARY (is the purpose backed by commitments others hold the brand to?), REFLECTIVE (do outside records match the claims?) and INTENTIONAL (credibility). A registry the brand does not appear on is not proof of anything bad, only an absence of outside proof; a regulator action or lawsuit about claims is serious. Count it once with the earned media analysis.`;
}

// ══ 4. Category visibility ═══════════════════════════════════════

export const CV_SOURCES = [
  { id: 'google', label: 'Google page one' },
  { id: 'overview', label: 'Google AI Overview' },
  // v5.5.0: ChatGPT, through the OpenAI Responses API with web search.
  { id: 'chatgpt', label: 'ChatGPT' },
  { id: 'perplexity', label: 'Perplexity' },
  { id: 'grok', label: 'Grok' },
  { id: 'claude', label: 'Claude' },
];

export function categoryQuestionsPrompt({ brand, industry = '', context = '', site = '' }) {
  return `Write 10 questions that a buyer, partner or journalist in ${tidy(brand, 120)}'s market would type into Google or ask an AI assistant when looking for a company like it, WITHOUT naming ${tidy(brand, 120)} or any company.
${industry ? `Sector: ${tidy(industry, 80)}.\n` : ''}${context ? `About the brand and its market: ${tidy(context, 1200)}\n` : ''}${site ? `From its website: ${tidy(site, 1200)}\n` : ''}
Mix them: about four that ask who the leading or best providers are ("best ... companies", "top ... providers for ..."), about three that ask how to solve the problem the brand solves, and about three that compare approaches or ask for alternatives. Write them as real people would, short and specific to this market, in US English.
Answer with a JSON array of 10 strings only.`;
}

export function parseQuestions(raw) {
  const t = String(raw || '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('['); const b = t.lastIndexOf(']');
  let arr = null;
  try { arr = JSON.parse(a >= 0 && b > a ? t.slice(a, b + 1) : t); } catch { arr = null; }
  const list = Array.isArray(arr) ? arr : t.split('\n').map(l => l.replace(/^\s*[-*\d.)]+\s*/, ''));
  return [...new Set(list.map(q => tidy(q, 160)).filter(q => q.length > 8))].slice(0, 12);
}

export const AI_ANSWER_PROMPT = (q) => `${q}

Answer as you would for anyone asking: name the specific companies or organizations you would point them to, with a sentence on each, and cite your sources.`;

// The names a brand or competitor can appear under in text: its name, its
// name without a legal suffix, and its domain's first label.
export function entityPatterns({ name = '', domain = '' }) {
  const base = String(name || '').trim();
  const bare = base.replace(/\b(inc|llc|ltd|limited|corp|corporation|co|plc|gmbh|group|holdings)\.?$/i, '').trim();
  const label = hostOf(domain).split('.')[0] || '';
  return [...new Set([base, bare, label.length >= 4 ? label : ''].filter(x => x && x.length >= 3))];
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function mentionsIn(text, entity) {
  const t = String(text || '');
  let first = -1;
  entityPatterns(entity).forEach(p => {
    const m = new RegExp(`(^|[^A-Za-z0-9])${esc(p)}(?=$|[^A-Za-z0-9])`, 'i').exec(t);
    if (m && (first < 0 || m.index < first)) first = m.index;
  });
  return first;
}

// One cell: which entities a source's answer to one question names, in order.
export function matchCell(text, links = [], entities = []) {
  const found = entities.map(e => {
    let at = mentionsIn(text, e);
    const dom = hostOf(e.domain);
    if (at < 0 && dom && links.some(l => hostOf(l) === dom || hostOf(l).endsWith(`.${dom}`))) at = String(text || '').length;
    return { id: e.id, at };
  }).filter(x => x.at >= 0).sort((a, b) => a.at - b.at);
  return found.map((x, i) => ({ id: x.id, rank: i + 1 }));
}

// The whole check: per question and source, who appears; per entity, the
// share of answered cells it appears in.
export function categoryResults({ questions = [], cells = {}, entities = [] }) {
  const rows = questions.map((q, qi) => ({
    question: q,
    sources: Object.fromEntries(CV_SOURCES.map(src => {
      const c = cells[`${qi}:${src.id}`];
      return [src.id, c && c.ok ? { ok: true, found: matchCell(c.text, c.links, entities) } : { ok: false, error: c?.error || null }];
    })),
  }));
  const answered = rows.flatMap(r => CV_SOURCES.filter(s => r.sources[s.id].ok).map(s => r.sources[s.id]));
  const share = Object.fromEntries(entities.map(e => {
    const hits = answered.filter(c => c.found.some(f => f.id === e.id));
    const top = answered.filter(c => c.found[0]?.id === e.id);
    return [e.id, { appears: hits.length, first: top.length, pct: answered.length ? Math.round((hits.length / answered.length) * 100) : 0 }];
  }));
  const bySource = Object.fromEntries(CV_SOURCES.map(src => {
    const cs = rows.map(r => r.sources[src.id]).filter(c => c.ok);
    return [src.id, { answered: cs.length, brand: cs.filter(c => c.found.some(f => f.id === 'brand')).length }];
  }));
  return { rows, share, bySource, answered: answered.length };
}

export function categoryText(cv) {
  if (!cv?.results) return '';
  const { results: r, entities } = cv;
  const name = (id) => entities.find(e => e.id === id)?.name || id;
  const order = [...entities].sort((a, b) => (r.share[b.id]?.pct || 0) - (r.share[a.id]?.pct || 0));
  return [
    `[API Data] Category visibility: ${cv.questions.length} unbranded questions through Google (SerpApi) and AI engines, ${r.answered} answers read.`,
    '',
    'SHARE OF CATEGORY ANSWERS',
    ...order.map(e => `- ${e.name}${e.id === 'brand' ? ' (the brand)' : ''}: in ${r.share[e.id].pct}% of answers, named first in ${r.share[e.id].first}.`),
    '',
    'BY SOURCE',
    ...CV_SOURCES.map(s => `- ${s.label}: the brand appears in ${r.bySource[s.id].brand} of ${r.bySource[s.id].answered} answered.`),
    '',
    'QUESTIONS',
    ...r.rows.map(row => `- ${row.question}: ${CV_SOURCES.map(s => { const c = row.sources[s.id]; return `${s.label} ${!c.ok ? 'n/a' : c.found.length ? c.found.map(f => name(f.id)).join(', ') : 'none'}`; }).join('; ')}`),
  ].join('\n');
}

export function categoryPromptBlock(cv) {
  if (!cv?.results) return '';
  const { results: r, entities } = cv;
  const b = r.share.brand || { pct: 0, first: 0 };
  const peers = entities.filter(e => e.id !== 'brand').map(e => `${e.name} ${r.share[e.id]?.pct ?? 0}%`).join(', ');
  return `CATEGORY VISIBILITY (measured: ${cv.questions.length} questions a buyer would ask without naming any company, through Google page one, Google's AI Overview and the AI engines ${CV_SOURCES.filter(x => !['google', 'overview'].includes(x.id) && r.bySource[x.id]?.answered).map(x => x.label).join(', ') || 'none'}): the brand appears in ${b.pct}% of ${r.answered} answers and is named first in ${b.first}${peers ? `; competitors: ${peers}` : ''}.
By source: ${CV_SOURCES.map(s => `${s.label} ${r.bySource[s.id].brand}/${r.bySource[s.id].answered}`).join(', ')}.
Use it for AWAKE (does the brand lead its category conversation, or is it absent from it?) and COGENT (does it understand and win how people now find providers?). Weigh it against the competitors: the share relative to theirs matters more than the absolute figure. Count it once with the AI reputation analysis.`;
}

// ══ What the client report may show ══════════════════════════════

export function clientOutsideIn({ readiness = null, timeline = null, proof = null, category = null } = {}) {
  const out = {};
  if (readiness) out.readiness = { score: readiness.score, items: readiness.items.map(i => ({ id: i.id, label: i.label, status: i.status, detail: i.detail })), crawlers: readiness.crawlers.map(c => ({ agent: c.agent, engine: c.engine, use: c.use, status: c.status })) };
  if (timeline) out.timeline = { stability: timeline.stability, summary: timeline.summary, points: timeline.points.map(p => ({ label: p.label, date: p.date, found: p.found, purpose: p.purpose, themes: p.themes })) };
  if (proof) out.proof = { verdict: proof.verdict, registries: proof.registries.filter(r => r.status !== 'not_relevant').map(r => ({ registry: r.registry, status: r.status, detail: r.detail, url: r.url })), certifications: proof.certifications, challenges: proof.challenges };
  if (category?.results) out.category = { questions: category.questions, entities: category.entities.map(e => ({ id: e.id, name: e.name })), share: category.results.share, bySource: category.results.bySource, answered: category.results.answered, rows: category.results.rows.map(r => ({ question: r.question, sources: Object.fromEntries(Object.entries(r.sources).map(([k, v]) => [k, v.ok ? { ok: true, ids: v.found.map(f => f.id) } : { ok: false }])) })) };
  return Object.keys(out).length ? out : null;
}
