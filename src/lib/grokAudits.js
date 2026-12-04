// Grok X audits (v4.24.0).
//
// Grok's X search reads what people say on X, which no other source in the
// Compass can see. Four runs, each through api/grok.js:
//
// - social:  the X conversation about the brand over the last 90 days:
//            volume, sentiment, the main voices, recurring praise and
//            complaints, and whether the brand replies.
// - earned:  which coverage and earned creative travelled on X, who shared
//            it, and the brand's share of the X conversation against the
//            competitors named in Setup.
// - website: a light check of whether the X conversation bears out the
//            site's main claims.
// - pulse:   a quick pulse of the X conversation, for the teaser read.
//
// Each run returns the same structured answer. On the steps it is shown as
// an editable report that the step analysis reads; its scorecard reaches
// final scoring routed to the attributes each dimension measures, counted
// once with the step's own analysis. Corrections the assessor makes in the
// report reach scoring too.

import { contextFields, socialHandles, readScorecardText } from './perplexityAudits.js';

export const GROK_AUDIT_PREFIX = '[Grok X audit:';
export const X_WINDOW_DAYS = 90;

// The most posts a run should read, and the most searches it may make. X
// search is billed per post fetched, so these keep a run's cost bounded.
// Fewer searches since v4.24.8: each one adds time, and a run must finish
// inside Vercel's five minutes.
export const GROK_LIMITS = {
  social: { posts: 100, toolCalls: 6 },
  earned: { posts: 100, toolCalls: 6 },
  website: { posts: 50, toolCalls: 4 },
  pulse: { posts: 40, toolCalls: 3 },
  // The earned check runs as two shorter runs side by side (v4.25.3): one
  // traces the coverage on X, the other measures share of conversation.
  'earned:pickup': { posts: 80, toolCalls: 5 },
  'earned:share': { posts: 60, toolCalls: 4 },
};
export const limitKey = (kind, part) => (part && GROK_LIMITS[`${kind}:${part}`] ? `${kind}:${part}` : kind);
export const EARNED_PARTS = ['pickup', 'share'];

// The dimensions each run scores and the attributes each one is evidence
// for. The pulse has no scorecard: the teaser's own scoring reads it.
export const GROK_KINDS = {
  social: {
    label: 'X conversation audit',
    dimensions: [
      ['Conversation volume', ['AWARE']],
      ['Sentiment', ['REFLECTIVE', 'AWARE']],
      ['Influential voices', ['AWAKE']],
      ['Brand responsiveness', ['AWARE']],
    ],
  },
  earned: {
    label: 'Social pickup of coverage',
    dimensions: [
      ['Coverage pickup on X', ['AWAKE']],
      ['Quality of amplifiers', ['INTENTIONAL']],
      ['Share of X conversation', ['AWAKE']],
    ],
  },
  website: {
    label: 'Claims versus conversation',
    dimensions: [
      ['Claims borne out on X', ['INTENTIONAL', 'REFLECTIVE']],
    ],
  },
  pulse: { label: 'X conversation pulse', dimensions: [] },
};
export const isGrokKind = (k) => Object.prototype.hasOwnProperty.call(GROK_KINDS, k);

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const tidy = (v, n) => String(v ?? '').replace(/[—–]/g, '-').replace(/[ \t]+/g, ' ').trim().slice(0, n);
const isoDate = (d) => d.toISOString().slice(0, 10);
export const xWindow = (now = new Date()) => ({ from: isoDate(new Date(now.getTime() - X_WINDOW_DAYS * 86400000)), to: isoDate(now) });

// ── Prompts ──

const RULES = `RULES
- Read real posts with X search before you judge. Never invent a post, an account, a follower count or a figure.
- Read no more than POSTS_CAP posts in all. Prefer the posts with the most reach and the most substance.
- Count posts by others about the brand, not the brand's own posts, unless a question asks about the brand's own replies.
- If there is little or no conversation, say so plainly: that is a finding, not a failure. Use zeros and empty lists where nothing was found.
- Percentages are shares of the posts you read and sum to 100, or are all 0 when you read none.
- Scores run from 1 to 10. Score what you found, and say in the justification what the score rests on. Cite a post link as the example where you have one.
- Fill every field of the JSON. Fields this question does not ask about stay empty: empty lists, zeros, and empty text.
- Write in US English. Do not use em dashes or en dashes.`;

const rules = (key) => RULES.replace('POSTS_CAP', String(GROK_LIMITS[key]?.posts || 100));

const brandLines = ({ brand, url, context = '', social = {} }) => {
  const c = contextFields(context);
  const handles = socialHandles(social).filter(h => /(^|\.)(x|twitter)\.com\//i.test(h.url.replace(/^https?:\/\//i, '').replace(/^www\./i, '')) || h.label === 'X');
  return {
    competitors: c.competitors,
    text: `- Brand: ${clip(brand, 120)}
- Website: ${clip(url, 200) || 'not given'}
- The brand's own X account: ${handles.length ? handles.map(h => h.url).join(', ') : 'not given: find it if there is one, and say if there is none'}
- Audiences: ${c.audiences || 'not given'}`,
  };
};

export function grokPrompt(kind, input = {}, now = new Date()) {
  const w = xWindow(now);
  const b = brandLines(input);
  const window = `from ${w.from} to ${w.to} (the last ${X_WINDOW_DAYS} days)`;
  const competitors = b.competitors.length ? b.competitors.slice(0, 6).join(', ') : '';

  if (kind === 'social') return `Audit the conversation about ${clip(input.brand, 120)} on X ${window}.

BRAND
${b.text}

QUESTIONS
1. Volume: how much do other people post about the brand? Set volume.level (none, low, moderate or high) and volume.postsRead, and describe the pattern in volume.note (steady, or spikes around news).
2. Sentiment: the share of posts that are positive, neutral, negative and mixed toward the brand.
3. Main voices: up to eight accounts that shape the conversation (journalists, analysts, customers, employees, critics, influencers, competitors), each with its role, its stance toward the brand, a one-line note and a post link.
4. Recurring praise and recurring complaints or questions: up to five of each, in plain words.
5. Brand replies: whether the brand's own account replies to questions and criticism (none, rarely, sometimes or often; noAccount if it has no X account), with a note.
6. The brand's own account: its handle, roughly how many posts a week, the main themes it posts about (up to five), the engagement its posts get (typical likes, reposts and replies, and which posts did best), and its voice in a sentence. Leave it empty if there is no account.
7. Key findings a brand strategist would act on, five at most, and the limits of what X search could see.
7. Scorecard, in this order: Conversation volume; Sentiment; Influential voices (are credible, influential people talking about the brand, and favorably); Brand responsiveness.

${rules(kind)}`;

  if (kind === 'earned') {
    const items = (input.coverage || []).slice(0, 8).map(it => `- ${clip(it.title, 160)}${it.outlet ? ` (${clip(it.outlet, 60)})` : ''}${it.url ? ` ${clip(it.url, 200)}` : ''}`).join('\n');
    const peers = b.competitors.slice(0, 3).join(', ');
    if (input.part === 'share') return `Measure ${clip(input.brand, 120)}'s share of the conversation on X ${window}, against its competitors.

BRAND
${b.text}
- Competitors: ${peers || 'not given: choose the three closest and name them'}

QUESTIONS
1. Share of X conversation: of the posts about the brand and ${peers ? `these competitors: ${peers}` : 'its three closest competitors'}, what share is about the brand (0 to 100)? Give each competitor's share in shareOfConversation.peers, and say how you estimated it in shareOfConversation.note. A rough estimate from a sample of posts is fine; say so.
2. Key findings about how the brand's voice on X compares, three at most, and the limits of what X search could see.
3. Scorecard: one row, Share of X conversation.
Leave pickup and voices empty. Keep it quick.

${rules('earned:share')}`;
    return `Find out how ${clip(input.brand, 120)}'s earned media travelled on X ${window}.

BRAND
${b.text}
${items ? `\nCOVERAGE FOUND FOR THIS BRAND (check whether each was shared on X)\n${items}\n` : ''}
QUESTIONS
1. Pickup: which articles, interviews, campaigns or earned creative about the brand were shared on X? Up to eight in pickup, each with the item, its link, who shared it (handles, and whether the brand, staff, journalists, the outlet or independent voices) and a note on how far it travelled.
2. Amplifiers: were the people sharing it credible and independent, or mostly the brand and its staff? List the main ones in voices, with their role and stance.
3. Key findings, three at most, and the limits of what X search could see.
4. Scorecard, in this order: Coverage pickup on X; Quality of amplifiers.
Leave shareOfConversation empty: another run measures it.

${rules('earned:pickup')}`;
  }

  if (kind === 'website') return `Check whether the conversation on X ${window} bears out what ${clip(input.brand, 120)} claims on its website.

BRAND
${b.text}

QUESTIONS
1. Read the homepage and about content with web search, and take the three to five main claims the site makes (what the brand does, what it stands for, what results it delivers).
2. For each claim, look on X for posts by others that support it, contradict it, or are mixed. Set the verdict (supported, mixed, contradicted or noEvidence), give the evidence in a sentence and a post link where there is one.
3. Key findings, three at most, and the limits of what X search could see.
4. Scorecard: one row, Claims borne out on X.
Keep this light: it is a quick check, not a full audit.

${rules(kind)}`;

  // pulse
  return `Give a quick pulse of the conversation about ${clip(input.brand, 120)} on X ${window}.

BRAND
${b.text}

QUESTIONS
1. Volume: none, low, moderate or high, the posts you read, and a one-line note.
2. Sentiment: the share of posts that are positive, neutral, negative and mixed.
3. Up to four main voices, with role, stance and a post link.
4. Up to three recurring points of praise and three recurring complaints.
5. Whether the brand replies on X (none, rarely, sometimes, often, or noAccount).
6. Three key findings at most, and the limits of what X search could see.
Leave the scorecard empty. Keep it short: this is a quick read.

${rules(kind)}`;
}

export const GROK_INSTRUCTIONS = 'You are a social listening analyst at a communications agency. You use X search to read what people actually say about a brand, and you report it honestly with links to the posts. You never invent posts, accounts or figures.';

// ── Structured answer (strict: every field required) ──

const str = { type: 'string' };
const num = { type: 'number' };
const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const STANCES = ['positive', 'neutral', 'negative', 'mixed'];
const VOLUME = ['none', 'low', 'moderate', 'high'];
const REPLIES = ['none', 'rarely', 'sometimes', 'often', 'noAccount'];
const VERDICTS = ['supported', 'mixed', 'contradicted', 'noEvidence'];
export const GROK_SCHEMA = obj({
  summary: { type: 'array', items: str },
  scorecard: { type: 'array', items: obj({ dimension: str, score: num, justification: str, example: str }) },
  volume: obj({ level: { type: 'string', enum: VOLUME }, postsRead: num, note: str }),
  sentiment: obj({ positive: num, neutral: num, negative: num, mixed: num }),
  voices: { type: 'array', items: obj({ handle: str, role: str, stance: { type: 'string', enum: STANCES }, note: str, url: str }) },
  praise: { type: 'array', items: str },
  complaints: { type: 'array', items: str },
  brandReplies: obj({ level: { type: 'string', enum: REPLIES }, note: str }),
  ownAccount: obj({ handle: str, postsPerWeek: num, themes: { type: 'array', items: str }, engagement: str, voice: str }),
  pickup: { type: 'array', items: obj({ item: str, url: str, sharedBy: str, note: str }) },
  shareOfConversation: obj({ brandShare: num, peers: { type: 'array', items: obj({ name: str, share: num }) }, note: str }),
  claims: { type: 'array', items: obj({ claim: str, verdict: { type: 'string', enum: VERDICTS }, evidence: str, url: str }) },
  limitations: { type: 'array', items: str },
});

const pct = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0; };
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const list = (v, n, len = 300) => (Array.isArray(v) ? v : []).map(x => tidy(x, len)).filter(Boolean).slice(0, n);
const link = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim().slice(0, 300) : '');

export function normalizeGrokAudit(raw, kind) {
  if (!raw || typeof raw !== 'object' || !isGrokKind(kind)) return null;
  const dims = GROK_KINDS[kind].dimensions;
  const rows = Array.isArray(raw.scorecard) ? raw.scorecard : [];
  const scorecard = dims.map(([name], i) => {
    const r = rows.find(x => String(x?.dimension || '').toLowerCase().startsWith(name.toLowerCase().split(' ')[0])) || rows[i] || {};
    const sc = Number(r.score);
    return { dimension: name, score: Number.isFinite(sc) && sc > 0 ? Math.max(1, Math.min(10, Math.round(sc))) : null, justification: tidy(r.justification, 400), example: link(r.example) || tidy(r.example, 300) };
  });
  const s = raw.sentiment || {};
  const sv = raw.shareOfConversation || {};
  const out = {
    summary: list(raw.summary, 5, 400),
    scorecard,
    volume: { level: oneOf(raw.volume?.level, VOLUME, 'none'), postsRead: Math.max(0, Math.round(Number(raw.volume?.postsRead) || 0)), note: tidy(raw.volume?.note, 300) },
    sentiment: { positive: pct(s.positive), neutral: pct(s.neutral), negative: pct(s.negative), mixed: pct(s.mixed) },
    voices: (Array.isArray(raw.voices) ? raw.voices : []).map(v => ({
      handle: tidy(v?.handle, 60), role: tidy(v?.role, 60), stance: oneOf(v?.stance, STANCES, 'neutral'), note: tidy(v?.note, 240), url: link(v?.url),
    })).filter(v => v.handle).slice(0, 8),
    praise: list(raw.praise, 5, 240),
    complaints: list(raw.complaints, 5, 240),
    brandReplies: { level: oneOf(raw.brandReplies?.level, REPLIES, 'none'), note: tidy(raw.brandReplies?.note, 300) },
    // The brand's own X account (v4.24.9), so the social step needs no
    // separate X paste box.
    ownAccount: {
      handle: tidy(raw.ownAccount?.handle, 60),
      postsPerWeek: Math.max(0, Math.round((Number(raw.ownAccount?.postsPerWeek) || 0) * 10) / 10),
      themes: list(raw.ownAccount?.themes, 5, 120),
      engagement: tidy(raw.ownAccount?.engagement, 300),
      voice: tidy(raw.ownAccount?.voice, 240),
    },
    pickup: (Array.isArray(raw.pickup) ? raw.pickup : []).map(p => ({ item: tidy(p?.item, 200), url: link(p?.url), sharedBy: tidy(p?.sharedBy, 200), note: tidy(p?.note, 240) })).filter(p => p.item).slice(0, 10),
    shareOfConversation: {
      brandShare: pct(sv.brandShare),
      peers: (Array.isArray(sv.peers) ? sv.peers : []).map(p => ({ name: tidy(p?.name, 80), share: pct(p?.share) })).filter(p => p.name).slice(0, 8),
      note: tidy(sv.note, 300),
    },
    claims: (Array.isArray(raw.claims) ? raw.claims : []).map(c => ({ claim: tidy(c?.claim, 240), verdict: oneOf(c?.verdict, VERDICTS, 'noEvidence'), evidence: tidy(c?.evidence, 300), url: link(c?.url) })).filter(c => c.claim).slice(0, 6),
    limitations: list(raw.limitations, 4, 300),
  };
  const anything = out.summary.length || out.scorecard.some(r => r.score != null) || out.voices.length || out.volume.postsRead || out.claims.length || out.pickup.length;
  return anything ? out : null;
}

const sentimentLine = (s) => `${s.positive}% positive, ${s.neutral}% neutral, ${s.negative}% negative, ${s.mixed}% mixed`;
const REPLY_WORDS = { none: 'does not reply', rarely: 'rarely replies', sometimes: 'sometimes replies', often: 'often replies', noAccount: 'has no X account' };
const VERDICT_WORDS = { supported: 'Supported', mixed: 'Mixed', contradicted: 'Contradicted', noEvidence: 'No evidence' };

// ── The editable report ──

export function grokAuditText(audit, kind, { ranAt = null, postsFetched = null, brand = '' } = {}) {
  const a = normalizeGrokAudit(audit, kind);
  if (!a) return '';
  const lines = [`${GROK_AUDIT_PREFIX} ${GROK_KINDS[kind].label.toLowerCase()} through Grok's X search, last ${X_WINDOW_DAYS} days${ranAt ? `, run ${String(ranAt).slice(0, 10)}` : ''}${postsFetched ? `, ${postsFetched} posts read` : ''}. Check it and correct anything that is wrong.]`, ''];
  if (a.summary.length) { lines.push('EXECUTIVE SUMMARY'); a.summary.forEach(x => lines.push(`- ${x}`)); lines.push(''); }
  if (a.scorecard.length) {
    lines.push('SCORECARD');
    a.scorecard.forEach(r => lines.push(`- ${r.dimension}: ${r.score ?? 'n/a'}/10. ${r.justification}${r.example ? ` (${r.example})` : ''}`));
    lines.push('');
  }
  if (kind === 'social' || kind === 'pulse') {
    lines.push('CONVERSATION');
    lines.push(`- Volume: ${a.volume.level}${a.volume.postsRead ? `, about ${a.volume.postsRead} posts read` : ''}.${a.volume.note ? ` ${a.volume.note}` : ''}`);
    if (a.volume.postsRead) lines.push(`- Sentiment: ${sentimentLine(a.sentiment)}.`);
    lines.push(`- The brand ${REPLY_WORDS[a.brandReplies.level]} on X.${a.brandReplies.note ? ` ${a.brandReplies.note}` : ''}`);
    lines.push('');
  }
  const own = a.ownAccount;
  if (kind === 'social' && (own.handle || own.themes.length || own.engagement)) {
    lines.push("THE BRAND'S OWN ACCOUNT");
    if (own.handle) lines.push(`- Handle: ${own.handle}${own.postsPerWeek ? `, about ${own.postsPerWeek} posts a week` : ''}`);
    if (own.themes.length) lines.push(`- Posts about: ${own.themes.join('; ')}`);
    if (own.engagement) lines.push(`- Engagement: ${own.engagement}`);
    if (own.voice) lines.push(`- Voice: ${own.voice}`);
    lines.push('');
  }
  if (a.voices.length) {
    lines.push(kind === 'earned' ? 'WHO AMPLIFIED IT' : 'MAIN VOICES');
    a.voices.forEach(v => lines.push(`- ${v.handle} (${[v.role, v.stance].filter(Boolean).join(', ')}): ${v.note}${v.url ? ` ${v.url}` : ''}`));
    lines.push('');
  }
  if (a.praise.length) { lines.push('RECURRING PRAISE'); a.praise.forEach(x => lines.push(`- ${x}`)); lines.push(''); }
  if (a.complaints.length) { lines.push('RECURRING COMPLAINTS AND QUESTIONS'); a.complaints.forEach(x => lines.push(`- ${x}`)); lines.push(''); }
  if (kind === 'earned') {
    lines.push('PICKUP ON X');
    if (a.pickup.length) a.pickup.forEach(p => lines.push(`- ${p.item}${p.url ? ` ${p.url}` : ''}. Shared by ${p.sharedBy || 'unknown'}.${p.note ? ` ${p.note}` : ''}`));
    else lines.push('- No coverage was found shared on X in the window.');
    lines.push('');
    const sv = a.shareOfConversation;
    if (sv.peers.length || sv.brandShare) {
      lines.push('SHARE OF X CONVERSATION');
      lines.push(`- ${clip(brand, 80) || 'The brand'}: ${sv.brandShare}%`);
      sv.peers.forEach(p => lines.push(`- ${p.name}: ${p.share}%`));
      if (sv.note) lines.push(`- How it was estimated: ${sv.note}`);
      lines.push('');
    }
  }
  if (kind === 'website' && a.claims.length) {
    lines.push('CLAIMS');
    a.claims.forEach(c => lines.push(`- ${VERDICT_WORDS[c.verdict]}: ${c.claim}. ${c.evidence}${c.url ? ` ${c.url}` : ''}`));
    lines.push('');
  }
  if (a.limitations.length) { lines.push('LIMITATIONS'); a.limitations.forEach(x => lines.push(`- ${x}`)); }
  return lines.join('\n').trim();
}

// ── What scoring reads ──

const HEADINGS = {
  social: 'X CONVERSATION',
  earned: 'SOCIAL PICKUP OF EARNED MEDIA',
  website: 'WEBSITE CLAIMS VERSUS THE X CONVERSATION',
  pulse: 'X CONVERSATION PULSE',
};

export function grokPromptBlock(audit, kind, editedText = null) {
  const a = normalizeGrokAudit(audit, kind);
  if (!a) return '';
  const edited = readScorecardText(editedText);
  const routes = Object.fromEntries(GROK_KINDS[kind].dimensions);
  const card = a.scorecard.map(r => {
    const e = edited?.scores?.[r.dimension.toLowerCase()];
    return e ? { ...r, score: e.score, justification: e.justification || r.justification } : r;
  }).filter(r => r.score != null);
  const summary = edited?.summary?.length ? edited.summary : a.summary;
  const out = [`${HEADINGS[kind]} (Grok's X search over the last ${X_WINDOW_DAYS} days${kind === 'pulse' ? '' : ', checked by the assessor'}):`];
  if (summary.length) out.push('Key findings:', ...summary.slice(0, 5).map(x => `- ${clip(x, 260)}`));
  if (kind === 'social' || kind === 'pulse') {
    out.push(`Volume: ${a.volume.level}${a.volume.postsRead ? ` (about ${a.volume.postsRead} posts read)` : ''}.${a.volume.postsRead ? ` Sentiment: ${sentimentLine(a.sentiment)}.` : ''} The brand ${REPLY_WORDS[a.brandReplies.level]} on X.`);
    if (a.voices.length) out.push(`Main voices: ${a.voices.slice(0, 5).map(v => `${v.handle} (${v.role || 'voice'}, ${v.stance})`).join('; ')}.`);
    const o = a.ownAccount;
    if (kind === 'social' && o.handle) out.push(`The brand's own account ${o.handle}: ${o.postsPerWeek ? `about ${o.postsPerWeek} posts a week` : 'posting rate unclear'}${o.themes.length ? `, about ${o.themes.slice(0, 3).join(', ')}` : ''}.${o.engagement ? ` Engagement: ${clip(o.engagement, 160)}` : ''}${o.voice ? ` Voice: ${clip(o.voice, 120)}` : ''}`);
    if (a.complaints.length) out.push(`Recurring complaints: ${a.complaints.slice(0, 3).map(x => clip(x, 120)).join('; ')}.`);
    if (a.praise.length) out.push(`Recurring praise: ${a.praise.slice(0, 3).map(x => clip(x, 120)).join('; ')}.`);
  }
  if (kind === 'earned') {
    out.push(a.pickup.length ? `Coverage shared on X: ${a.pickup.slice(0, 5).map(p => `${clip(p.item, 90)} (shared by ${clip(p.sharedBy, 80) || 'unknown'})`).join('; ')}.` : 'No coverage was found shared on X in the window.');
    const sv = a.shareOfConversation;
    if (sv.peers.length) out.push(`Share of X conversation: the brand ${sv.brandShare}%, ${sv.peers.map(p => `${p.name} ${p.share}%`).join(', ')}.`);
  }
  if (kind === 'website' && a.claims.length) out.push(`Claims: ${a.claims.map(c => `${clip(c.claim, 100)}: ${VERDICT_WORDS[c.verdict].toLowerCase()}`).join('; ')}.`);
  if (card.length) {
    out.push('Scorecard (1 to 10):');
    card.forEach(r => out.push(`- ${r.dimension} ${r.score}/10${routes[r.dimension]?.length ? ` (evidence for ${routes[r.dimension].join(', ')})` : ''}: ${clip(r.justification, 200)}`));
  }
  if (kind === 'pulse') {
    out.push('Weigh this on AWARE and REFLECTIVE (what people say and whether the brand listens), and on AWAKE where influential voices are involved. Little or no conversation is a finding about reach, not proof of weakness elsewhere.');
  } else {
    out.push(`This is what people say on X, which the step's other evidence cannot see. Count each finding once with the step's analysis, and weigh it as evidence for the attributes named, not as a score to copy. A quiet X conversation is a finding about reach on X, not about the brand's work.`);
  }
  return out.join('\n');
}

// ── Inputs from the steps ──

// The coverage the earned step's media audit found, most notable first.
export function coverageForGrok(mediaAudit) {
  const items = Array.isArray(mediaAudit?.items) ? mediaAudit.items : [];
  const rank = (it) => (it.origin === 'independent' ? 0 : it.origin === 'announcement' ? 1 : 2);
  return [...items].sort((a, b) => rank(a) - rank(b)).slice(0, 12).map(it => ({ title: it.title, outlet: it.outlet, url: it.url }));
}

// The two earned runs as one answer (v4.25.3). Either may be missing: the
// audit keeps what came back and says what did not.
export function mergeEarnedParts(pickup, share) {
  const row = (raw, name) => (Array.isArray(raw?.scorecard) ? raw.scorecard : []).find(r => String(r?.dimension || '').toLowerCase().startsWith(name.toLowerCase().split(' ')[0])) || { dimension: name, score: 0, justification: 'Not measured: that run did not finish.', example: '' };
  const list = (k) => [...(Array.isArray(pickup?.[k]) ? pickup[k] : []), ...(Array.isArray(share?.[k]) ? share[k] : [])];
  return {
    summary: list('summary').slice(0, 5),
    scorecard: [row(pickup, 'Coverage pickup on X'), row(pickup, 'Quality of amplifiers'), row(share, 'Share of X conversation')],
    volume: pickup?.volume || share?.volume || { level: 'none', postsRead: 0, note: '' },
    sentiment: pickup?.sentiment || share?.sentiment || { positive: 0, neutral: 0, negative: 0, mixed: 0 },
    voices: Array.isArray(pickup?.voices) ? pickup.voices : [],
    praise: [], complaints: [],
    brandReplies: { level: 'none', note: '' },
    pickup: Array.isArray(pickup?.pickup) ? pickup.pickup : [],
    shareOfConversation: share?.shareOfConversation || { brandShare: 0, peers: [], note: '' },
    claims: [],
    limitations: [
      ...list('limitations'),
      ...(!pickup ? ['The run tracing coverage on X did not finish, so pickup and amplifiers are missing.'] : []),
      ...(!share ? ['The run measuring share of conversation did not finish, so share of voice is missing.'] : []),
    ].slice(0, 6),
  };
}

// Runs the earned check as its two parts at once.
export async function runEarnedGrok(input, fetchImpl = fetch, opts = {}) {
  const [p, s] = await Promise.all(EARNED_PARTS.map(part => runGrokAudit({ ...input, kind: 'earned', part }, fetchImpl, { ...opts, raw: true })));
  const ok = (r) => r.status === 'completed';
  if (!ok(p) && !ok(s)) return { status: 'failed', error: p.error || s.error, notConfigured: p.notConfigured || s.notConfigured };
  const audit = normalizeGrokAudit(mergeEarnedParts(ok(p) ? p.audit : null, ok(s) ? s.audit : null), 'earned');
  if (!audit) return { status: 'failed', error: 'Grok answered, but found nothing it could report.' };
  const sum = (k) => [p, s].filter(ok).reduce((t, r) => (r[k] == null ? t : (t ?? 0) + r[k]), null);
  return { status: 'completed', audit, citations: [...(p.citations || []), ...(s.citations || [])].slice(0, 100), postsFetched: sum('postsFetched'), cost: sum('cost'), partial: !(ok(p) && ok(s)) };
}

// ── Calling the endpoint (browser) ──

// Runs one audit. Never throws: a failure comes back with its reason.
// The browser gives up a little after the server's own limit, so a run
// never waits forever (v4.24.8).
export const CLIENT_TIMEOUT_MS = 300000;
export async function runGrokAudit(input, fetchImpl = fetch, { timeoutMs = CLIENT_TIMEOUT_MS, raw = false } = {}) {
  if (input.kind === 'earned' && !input.part && !raw) return runEarnedGrok(input, fetchImpl, { timeoutMs });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetchImpl('/api/grok', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal: controller.signal });
    if (r.status === 504 && !(r.headers?.get?.('content-type') || '').includes('json')) return { status: 'failed', error: 'Grok ran past the five-minute limit. Try again; quieter brands usually finish in one to two minutes.' };
    const body = await r.json().catch(() => ({}));
    if (!r.ok || body.status !== 'completed') return { status: 'failed', error: body.error || `HTTP ${r.status}`, notConfigured: !!body.notConfigured };
    if (raw) return body.audit && typeof body.audit === 'object' ? body : { status: 'failed', error: 'Grok answered, but its audit could not be read.' };
    const audit = normalizeGrokAudit(body.audit, input.kind);
    if (!audit) return { status: 'failed', error: 'Grok answered, but found nothing it could report.' };
    return { ...body, audit };
  } catch (e) {
    if (e?.name === 'AbortError') return { status: 'failed', error: 'No answer after five minutes, so the page stopped waiting. Try again.' };
    return { status: 'failed', error: e?.message || 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

// The teaser's X pulse, as a teaser evidence source: kept whole with its own
// status, optional, and never counted toward the minimum.
export async function teaserXPulse({ brandName, websiteUrl, context = '' }, fetchImpl = fetch) {
  const res = await runGrokAudit({ kind: 'pulse', brand: brandName, url: websiteUrl, context }, fetchImpl);
  if (res.status !== 'completed') return { status: 'failed', error: res.notConfigured ? 'Grok is not set up (XAI_API_KEY).' : res.error };
  return {
    status: 'ok',
    audit: res.audit,
    text: grokAuditText(res.audit, 'pulse', { ranAt: new Date().toISOString(), postsFetched: res.postsFetched }),
    citations: (res.citations || []).slice(0, 30),
    postsFetched: res.postsFetched ?? null,
    cost: res.cost ?? null,
  };
}

// No handles or links reach the prospect: Grok's own sentences can name
// accounts, which the read should not single out.
const anonymous = (t) => String(t || '').replace(/https?:\/\/\S+/g, '').replace(/@[A-Za-z0-9_]{1,15}\b/g, 'one account').replace(/\s{2,}/g, ' ').trim();

// What the prospect sees of the X pulse: a few plain lines, whitelisted
// field by field. Null when there is nothing worth showing.
export function clientXPulse(source) {
  if (source?.status !== 'ok') return null;
  const a = normalizeGrokAudit(source.audit, 'pulse');
  if (!a) return null;
  return {
    level: a.volume.level,
    postsRead: a.volume.postsRead,
    sentiment: a.volume.postsRead ? { ...a.sentiment } : null,
    replies: a.brandReplies.level,
    summary: a.summary.slice(0, 3).map(anonymous),
    praise: a.praise.slice(0, 2).map(anonymous),
    complaints: a.complaints.slice(0, 2).map(anonymous),
  };
}
export const X_LEVEL_WORDS = { none: 'Almost no conversation', low: 'A light conversation', moderate: 'A steady conversation', high: 'A busy conversation' };
export const X_REPLY_WORDS = REPLY_WORDS;
