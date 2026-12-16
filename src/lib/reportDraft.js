// Report draft (v5.8.0): a short, synthesized client report written from the
// finished full assessment and laid out in the Antenna magazine template (the
// one used for the Dimensional Energy proposal). Ten to thirteen US Letter pages (the AI, website and sustainability pages
// appear when the assessment holds their data): cover,
// what the Compass is, your score, the eight attributes, what we found, the
// view from outside, what to do, story ideas, Antenna's capabilities and how
// we work, and a back page.
//
// Claude writes the words (draftPrompt, normalizeDraft); the app lays them out
// (draftHtml) as one HTML document that opens in its own tab, where any line
// can be edited before it is saved as a PDF through the browser's print.
//
// The template's look: Inter, ink #0E161D, lime #DDE22F, slate #475B64, sand
// #EFEDE9, hairlines #D7D8DA, and Antenna's textured panels. No red.

import { ATTRIBUTES, MATURITY_STAGES, getMaturityStage } from '../data/rubric.js';
import { campaignCoherenceView } from './campaignCoherence.js';
import { DEFAULT_CONTACT } from './draftContact.js';
import { CHECK_COUNTS } from '../data/evidenceChecks.js';
import { THESIS_TENETS, levelLabel } from '../data/thesis.js';
import { AI_ENGINES } from './aiConvergence.js';
import { COPY_KIND_WORDS } from './copyAudit.js';
import { impactText, gradeOf, bandOf, letterOf, bandWord, shiftWord, FOUNDATIONS as IV_FOUNDATIONS, AUDIENCE_WORDS as IV_AUDIENCE } from './impactVoice.js';

export const DRAFT_PAGES = 9;
const INK = '#0E161D', LIME = '#DDE22F', SLATE = '#475B64', SAND = '#EFEDE9', HAIR = '#D7D8DA', POS = '#2F6B55', AMBER = '#9A6A12';

const clip = (s, n) => {
  const t = String(s ?? '').replace(/[—–]/g, ', ').replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '));
  return end > n * 0.6 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}...`;
};
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ── What Claude is given, and asked for ──
export function draftPrompt(input) {
  const a = input;
  const attrs = ATTRIBUTES.map(x => {
    const s = a.scores?.[x.id] || {};
    return `${x.id} (${x.name}, ${x.fullName}) ${s.score ?? '-'}/100. Findings: ${clip(s.findings || s.summary, 500)} Driving it: ${clip(s.impact, 250)} To improve: ${clip(s.actions, 250)}`;
  }).join('\n');
  return `You are a senior brand strategist at Antenna Group writing a short report from a finished Conscious Compass assessment of ${a.brandName} (${a.websiteUrl}). It goes to the client's leadership team and has to be useful on its own: what we found, why it matters to their business, and what to do about it. Write as a trusted partner speaking to senior clients: respectful, confident and generous about what is working, candid and constructive about what is not, never scolding or alarmist. Write to them as "you" and about Antenna as "we". It will be laid out as a designed report of nine to thirteen pages, so every field has a strict word limit. Plain, specific language: name the actual channel, claim, competitor or finding rather than speaking in generalities. US English. No em dashes or en dashes. No exclamation marks. No jargon such as "leverage", "synergy" or "holistic", and none of our internal terms: do not say "read", "teaser", "assessor", "signals", "lever", "lift" or "rescore"; say "this assessment" or "we found". Do not state or imply any timing, duration, date or deadline for the work (no days, weeks, months or quarters); describe sequence only as near term, mid term and longer term. No figures, names or facts that are not in the material below. Do not mention scores the material does not give. Avoid absolute judgements: do not describe how a brand or a competitor performs as "zero", "none", "never" or "nobody"; lean into less absolute words such as "few", "little", "rarely" or "barely". A figure from the material may still be quoted as a figure.

THE ASSESSMENT
Overall ${a.overall}/100, ${a.stage}.${a.benchmark ? ` Sector average ${a.benchmark.avg} (${a.benchmark.label}).` : ''}
Trust lenses: ${(a.lenses || []).map(l => `${l.name} ${l.score}`).join(', ')}.
Headline from the report: ${clip(a.headline, 200)}
Conclusion from the report: ${clip(a.conclusion, 700)}

THE EIGHT ATTRIBUTES
${attrs}

STEP READOUTS
Website: ${clip(a.readouts?.website, 900)}
Social: ${clip(a.readouts?.social, 700)}
AI reputation: ${clip(a.readouts?.ai, 1500)}
Reddit: ${clip(a.reddit, 1200) || 'Not gathered.'}
Earned media: ${clip(a.readouts?.earned, 700)}

THE VIEW FROM OUTSIDE
${clip(a.outsideText, 2600) || 'Not gathered.'}

WHAT EACH AI ENGINE SAID WHEN ASKED ABOUT THE BRAND
${AI_ENGINES.filter(e => a.aiAnswers?.[e.key]).map(e => `${e.name}: ${clip(a.aiAnswers[e.key], 1100)}`).join('\n') || 'Not gathered.'}

THE SUSTAINABILITY NARRATIVE
${a.sustainability?.present ? `${clip(a.sustainability.summary, 500)}${a.sustainability.verdict ? ` Verdict: ${a.sustainability.verdict.label}, ${a.sustainability.verdict.meaning}` : ''} Principles: ${THESIS_TENETS.map(t => `${t.name} ${levelLabel(a.sustainability.tenets?.[t.id]?.level)}`).join('; ')}.` : 'Not gathered.'}

THE IMPACT VOICE INDEX
${a.impactVoice?.tests ? impactText(a.impactVoice) : 'Not run.'}

STORY MATERIAL
Ideas from what the brand's audiences are asking: ${(a.audienceIdeas || []).slice(0, 6).map(x => `${x.title} (${[x.format, x.channel].filter(Boolean).join(', ')}). Questions: ${(x.questions || []).slice(0, 2).join(' / ')}. Why: ${clip(x.why, 160)}`).join(' | ') || 'Not gathered.'}
Earned creative starters: ${(a.eco?.opportunities || []).map(o => `Idea: ${clip(o.idea, 200)} Built on: ${clip(o.truth, 160)} Changes: ${clip(o.change, 140)}`).join(' | ') || 'Not gathered.'}

RECOMMENDATIONS IN THE REPORT
${(a.recommendations || []).slice(0, 6).map((r, i) => `${i + 1}. ${r.title}: ${clip(r.description, 260)} Benefit: ${clip(r.impact, 160)}`).join('\n') || 'None.'}

Return JSON only:
{"coverLine":"one line for the cover, at most 12 words","headline":"the report's verdict in one sentence, at most 16 words","summary":"what this read found, 2 or 3 sentences, at most 70 words","attributes":{${ATTRIBUTES.map(x => `"${x.id}":{"drives":"at most 40 words: what drives this score, citing the evidence we found","move":"at most 22 words: the one thing that would raise it, and why it would work"}`).join(',')}},"strengths":[{"title":"at most 6 words","text":"at most 30 words, with the evidence","soWhat":"at most 14 words on why it matters to the business"}],"priorities":[{"title":"at most 6 words","text":"at most 30 words, with the evidence","soWhat":"at most 14 words on what it costs the business today"}],"opportunity":"the single biggest opportunity this read shows, at most 45 words","recommendations":[{"title":"at most 5 words","attributes":["attribute names it moves, at most 2"],"text":"at most 28 words: what to do and why","firstStep":"at most 16 words: the first concrete step"}],"roadmap":[{"when":"Near term | Mid term | Longer term","title":"at most 5 words","text":"at most 24 words, with no timings"}],"stories":[{"title":"at most 9 words: a story or content idea","format":"at most 3 words, such as Explainer, Case study or Op-ed","channel":"at most 3 words","text":"at most 30 words: the angle and why the audience cares"}],"starters":[{"idea":"at most 28 words: an earned creative thought starter, an early idea to explore together, not a finished campaign","builtOn":"at most 16 words: the brand truth it builds on","change":"at most 14 words: what it would change for you"}],"aiLede":"how the AI engines describe you and what that means when buyers ask them, at most 40 words; empty if no engine answers are given","aiSynthesis":"at most 70 words: the synthesis of what the engines conclude, where they agree, where they differ and what that means when buyers ask them","aiViews":[{"engine":"the engine's name as given above","concludes":"at most 28 words: the conclusion this engine reaches about you"}],"reddit":{"summary":"at most 50 words: what people on Reddit say about you, or that there is little discussion","tone":"positive | mixed | negative | quiet"},"aiIdeal":"at most 30 words: what you would want the engines to say about you, in your own voice","webLede":"at most 45 words: what your website and messaging do well and where they fall short; empty if no copy audit is given","sustainLede":"at most 45 words on how you tell your sustainability story; empty if not gathered","ivLede":"at most 45 words: how well your impact story is heard, from the Impact Voice Index; empty if it was not run","nextSteps":"how we would start working together, at most 40 words, with no timings"}
Exactly 3 strengths, 3 priorities, 4 recommendations, 3 roadmap phases (near term, mid term, longer term, in that order), 4 stories and 3 starters. The recommendations come from the report's recommendations, in your words, most valuable first. Stories come from the story material where it is given, otherwise from the findings; each must be something this brand can credibly tell. Starters come from the earned creative starters where given. aiViews: one per engine whose answer is given above, at most 6. reddit: empty summary if Reddit was not gathered.`;
}

// The roadmap's three horizons. The draft never assumes how long work takes.
export const HORIZONS = ['Near term', 'Mid term', 'Longer term'];
const TIMING = /\b(\d+\s*(?:-|to)?\s*\d*\s*(?:days?|weeks?|months?|quarters?|years?)|first (?:30|60|90)|Q[1-4])\b/i;

// A backstop for the client voice: our internal terms, if Claude uses them
// anyway, become the words a client would use.
const CLIENT_WORDS = [
  [/\bthis read\b/gi, 'this assessment'], [/\bthe read\b/gi, 'the assessment'], [/\bour read\b/gi, 'our assessment'],
  [/\brescore the Compass\b/gi, 'reassess with the Compass'], [/\brescore\b/gi, 'reassess'],
  [/\bteaser\b/gi, 'assessment'], [/\bassessor\b/gi, 'Antenna team'],
  // Nothing absolute: "zero" as a judgement becomes "few" (a figure stays).
  [/\bregister zero\b/gi, 'barely register'], [/\bregisters zero\b/gi, 'barely registers'],
  // Never the names of things: net zero, zero waste, zero emissions, zero carbon.
  [/(?<!net[- ])\bzero\b(?![- ]?(?:percent|%|out of|\/|waste|emission|carbon|-))/gi, 'few'],
];
export const clientVoice = (t) => CLIENT_WORDS.reduce((x, [re, to]) => x.replace(re, to), String(t ?? ''));
const voiced = (v) => typeof v === 'string' ? clientVoice(v) : Array.isArray(v) ? v.map(voiced) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, voiced(x)])) : v;

// A quote from an AI engine is shown only if it is really in that engine's
// answer: compared without case, quotation marks, dashes or spacing.
const normQ = (t) => String(t ?? '').toLowerCase().replace(/[“”"‘’'`]/g, '').replace(/[—–-]/g, ' ').replace(/[.…]+$/g, '').replace(/\s+/g, ' ').trim();
export const quoteIn = (quote, answer) => { const q = normQ(quote); return q.length >= 12 && normQ(answer).includes(q); };

const firstJson = (raw) => {
  if (raw && typeof raw === 'object') return raw;
  const t = String(raw || '').replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  const body = a >= 0 && b > a ? t.slice(a, b + 1) : t;
  try { return JSON.parse(body); } catch { /* repaired below */ }
  try { return JSON.parse(body.replace(/[\r\n\t]+/g, ' ')); } catch { return null; }
};

// Claude's words, clipped to what each slot holds, with the report's own text
// standing in for anything missing, so a draft always lays out.
export function normalizeDraft(raw, input) {
  const raw0 = firstJson(raw) || {};
  const j = voiced(raw0);
  const s = input.scores || {};
  const names = Object.fromEntries(ATTRIBUTES.map(a => [a.name.toLowerCase(), a.name]));
  const list = (xs, n, fb) => {
    const out = (Array.isArray(xs) ? xs : []).map(x => ({ title: clip(x?.title, 48), text: clip(x?.text, 220), soWhat: clip(x?.soWhat, 100) })).filter(x => x.title && x.text).slice(0, n);
    return out.length ? out : fb;
  };
  const byScore = ATTRIBUTES.map(a => ({ a, sc: Number(s[a.id]?.score) || 0 })).sort((x, y) => y.sc - x.sc);
  const recs = (Array.isArray(j.recommendations) ? j.recommendations : []).map(r => ({
    title: clip(r?.title, 40), text: clip(r?.text, 200), firstStep: clip(r?.firstStep, 110),
    attributes: (Array.isArray(r?.attributes) ? r.attributes : []).map(x => names[String(x).toLowerCase()]).filter(Boolean).slice(0, 2),
  })).filter(r => r.title && r.text).slice(0, 4);
  return {
    coverLine: clip(j.coverLine, 90) || 'How you show up means something.',
    headline: clip(j.headline, 130) || clip(input.headline, 130) || `${input.brandName} scores ${input.overall} out of 100.`,
    summary: clip(j.summary, 480) || clip(input.conclusion, 480),
    attributes: Object.fromEntries(ATTRIBUTES.map(a => {
      const v = j.attributes?.[a.id];
      const drives = clip(typeof v === 'string' ? v : v?.drives, 280) || clip(s[a.id]?.findings || s[a.id]?.summary || a.description, 280);
      const move = clip(typeof v === 'object' ? v?.move : '', 170) || clip(String(s[a.id]?.actions || '').replace(/^To improve( the score)?:?\s*/i, ''), 170);
      return [a.id, { drives, move }];
    })),
    strengths: list(j.strengths, 3, byScore.slice(0, 3).map(({ a }) => ({ title: a.name, text: clip(s[a.id]?.findings || a.description, 200) }))),
    priorities: list(j.priorities, 3, byScore.slice(-3).reverse().map(({ a }) => ({ title: a.name, text: clip(s[a.id]?.actions || s[a.id]?.findings || a.description, 200) }))),
    outside: clip(j.outside, 360),
    opportunity: clip(j.opportunity, 320) || clip(input.opportunity, 320),
    implications: (Array.isArray(j.implications) ? j.implications : []).map(x => clip(x, 160)).filter(Boolean).slice(0, 3),
    roadmap: (() => {
      // The phases are always near, mid and longer term: no timings assumed.
      const r = (Array.isArray(j.roadmap) ? j.roadmap : []).map((x, i) => ({ when: HORIZONS[i], title: clip(x?.title, 40), text: clip(x?.text, 170) })).filter(x => x.title && x.text).slice(0, 3);
      return r.length === 3 && r.every(x => !TIMING.test(`${x.title} ${x.text}`)) ? r : [
        { when: HORIZONS[0], title: 'Confirm and baseline', text: 'Confirm these findings with your team and add your channel, analytics and audience data to set the baseline.' },
        { when: HORIZONS[1], title: 'Fix the fundamentals', text: 'Act on the priorities that hold you back most, starting with those quickest to change.' },
        { when: HORIZONS[2], title: 'Build and measure', text: 'Carry the story into every channel, then measure what moved with a follow-up Compass assessment.' },
      ];
    })(),
    stories: (() => {
      const r = (Array.isArray(j.stories) ? j.stories : []).map(x => ({ title: clip(x?.title, 70), format: clip(x?.format, 24), channel: clip(x?.channel, 24), text: clip(x?.text, 210) })).filter(x => x.title && x.text).slice(0, 4);
      return r.length >= 2 ? r : (input.audienceIdeas || []).slice(0, 4).map(x => ({ title: clip(x.title, 70), format: clip(x.format, 24), channel: clip(x.channel, 24), text: clip(x.why, 210) })).filter(x => x.title);
    })(),
    starters: (() => {
      const r = (Array.isArray(j.starters) ? j.starters : []).map(x => ({ idea: clip(x?.idea, 200), builtOn: clip(x?.builtOn, 110), change: clip(x?.change, 100) })).filter(x => x.idea).slice(0, 3);
      return r.length ? r : (input.eco?.opportunities || []).slice(0, 3).map(o => ({ idea: clip(o.idea, 200), builtOn: clip(o.truth, 110), change: clip(o.change, 100) }));
    })(),
    recommendations: recs.length ? recs : (input.recommendations || []).slice(0, 4).map(r => ({ title: clip(r.title, 40), text: clip(r.description, 200), firstStep: '', attributes: [] })),
    aiLede: clip(j.aiLede, 300),
    aiViews: (() => {
      const seen = new Set();
      return (Array.isArray(raw0.aiViews) ? raw0.aiViews : []).map(x => {
        const name = String(x?.engine || '').toLowerCase();
        const eng = AI_ENGINES.find(e => e.name.toLowerCase() === name || e.key === name);
        if (!eng || !input.aiAnswers?.[eng.key] || seen.has(eng.key)) return null;
        seen.add(eng.key);
        return { key: eng.key, engine: eng.name, concludes: clip(clientVoice(x?.concludes || x?.says), 200) };
      }).filter(x => x && x.concludes).slice(0, 6);
    })(),
    aiSynthesis: clip(j.aiSynthesis, 480),
    reddit: input.reddit && clip(j.reddit?.summary, 360) ? { summary: clip(j.reddit.summary, 360), tone: ['positive', 'mixed', 'negative', 'quiet'].includes(j.reddit?.tone) ? j.reddit.tone : 'mixed' } : null,
    aiIdeal: clip(j.aiIdeal, 220),
    webLede: clip(j.webLede, 340),
    sustainLede: clip(j.sustainLede, 340),
    ivLede: clip(j.ivLede, 340),
    compareLede: clip(j.compareLede, 300),
    nextSteps: (!TIMING.test(String(j.nextSteps || '')) && clip(j.nextSteps, 300)) || 'We would start by confirming these findings with your team, setting the baseline with your channel and analytics data, and agreeing the priorities that matter most to your business.',
  };
}

// ── Charts, as inline SVG ──
export function radarSvg(scores, { size = 300, dark = true, avg = null } = {}) {
  const c = size / 2; const r = size / 2 - 58;
  const n = ATTRIBUTES.length;
  const pt = (i, v) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [c + Math.cos(ang) * r * v, c + Math.sin(ang) * r * v]; };
  const line = dark ? 'rgba(255,255,255,0.2)' : HAIR;
  const text = dark ? '#FFFFFF' : INK;
  const rings = [1, 0.75, 0.5, 0.25].map(k => `<polygon points="${ATTRIBUTES.map((_, i) => pt(i, k).map(x => x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${line}" stroke-width="1"/>`).join('');
  const spokes = ATTRIBUTES.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${line}" stroke-width="1"/>`; }).join('');
  const vals = ATTRIBUTES.map(a => Math.max(0, Math.min(100, Number(scores?.[a.id]?.score) || 0)) / 100);
  const poly = vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' ');
  const avgPoly = avg != null ? `<polygon points="${ATTRIBUTES.map((_, i) => pt(i, avg / 100).map(x => x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${text}" stroke-opacity="0.55" stroke-width="1.2" stroke-dasharray="3 3"/>` : '';
  const top = [...vals].sort((x, y) => y - x)[1];
  const labels = ATTRIBUTES.map((a, i) => {
    const [x, y] = pt(i, 1.22);
    const anchor = Math.abs(x - c) < 4 ? 'middle' : x > c ? 'start' : 'end';
    const hi = vals[i] >= top;
    return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${anchor}" fill="${hi ? (dark ? LIME : INK) : text}"><tspan font-weight="600">${a.name}</tspan> ${Math.round(vals[i] * 100)}</text>`;
  }).join('');
  const fill = dark ? LIME : INK;
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Radar chart of the eight Compass attributes" style="display:block;overflow:visible"><g>${rings}${spokes}${avgPoly}<polygon points="${poly}" fill="${fill}" fill-opacity="${dark ? 0.22 : 0.12}" stroke="${fill}" stroke-width="2" stroke-linejoin="round"/>${vals.map((v, i) => { const [x, y] = pt(i, v); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${fill}"/>`; }).join('')}</g><g font-family="Inter, sans-serif" font-size="11.5">${labels}</g></svg>`;
}

const bars = (rows, opts) => `<div class="bars">${barRows(rows, opts)}</div>`;
// w: a fixed track width in px, or null for a track that fills what is left
// of the row (the outside-in tiles, so a row can never run past its column).
const barRows = (rows, { max = 100, unit = '', w = 300 } = {}) => rows.map(r => {
  const pct = Math.max(0, Math.min(100, (Number(r.value) || 0) / (max || 1) * 100));
  return `<div class="bar"><span class="bar-l${r.strong ? ' b' : ''}" title="${esc(r.label)}">${esc(r.label)}</span><span class="bar-t${w ? '' : ' fx'}"${w ? ` style="width:${w}px"` : ''}><span style="width:${pct.toFixed(1)}%;background:${r.strong ? INK : '#A9AEB3'}"></span></span><span class="bar-v">${esc(`${r.value}${unit}`)}</span>${r.note ? `<span class="bar-n">${esc(r.note)}</span>` : ''}</div>`;
}).join('');

// The six maturity stages as a strip, with the brand marked.
const maturityStrip = (overall, dark = false) => {
  return `<div class="mat">${MATURITY_STAGES.map(st => {
    const on = overall >= st.min && overall <= st.max;
    return `<div class="mat-s" style="flex:${st.max - st.min + 1};${on ? `background:${LIME};color:${INK}` : `border-top:3px solid ${dark ? 'rgba(255,255,255,0.3)' : HAIR};color:${dark ? 'rgba(255,255,255,0.75)' : SLATE}`}"><span>${esc(st.name)}</span><span>${st.min} to ${st.max}</span></div>`;
  }).join('')}</div>`;
};

const LOGO = (h = 30, color = INK) => `<svg viewBox="0 0 196 48" height="${h}" width="${Math.round(h * 196 / 48)}" role="img" aria-label="Antenna Group" style="display:block;color:${color}"><path fill="currentColor" d="M72.5747 23.7376V11.9861H67.0117V6.29013H72.5747V0.0351562H78.1847V6.29013H84.9713V11.9861H78.1847V23.7376C78.1847 25.6258 79.248 26.4937 81.1831 26.4937H84.9713V31.1849H80.5537C75.671 31.1849 72.5747 28.765 72.5747 23.7376Z"/><path fill="currentColor" d="M59.525 11.9856H40.3262V6.03164H45.9361V8.81119C48.0667 6.68059 51.5343 5.54688 55.0175 5.54688C60.3382 5.54688 65.135 8.44762 65.135 14.7378V31.1805H59.525V11.9817V11.9856Z"/><path fill="currentColor" d="M30.963 13.6744C30.963 11.1529 28.0779 10.1443 25.0325 10.1443C22.1787 10.1443 19.3952 11.4969 19.1529 13.6744H13.5898C14.0277 8.25606 19.6611 5.55078 25.0795 5.55078C30.4978 5.55078 36.5222 7.91985 36.5222 13.9168V31.1845H30.963V13.6744Z"/><path fill="currentColor" d="M34.114 19.6593L30.9669 19.3934H19.1685V31.184H13.5938V27.2512C13.5938 19.8039 17.3624 15.8828 25.0599 15.8828C29.2742 15.8828 31.483 17.0204 34.114 19.6514V19.6553V19.6593Z"/><path fill="currentColor" d="M6.4168 25.2852H0.517578V31.1844H6.4168V25.2852Z"/><path fill="currentColor" d="M112.356 19.386C112.372 19.128 112.38 18.87 112.38 18.608C112.38 11.3953 106.602 5.55078 99.4712 5.55078C92.3405 5.55078 86.5625 11.3992 86.5625 18.608C86.5625 25.8169 92.3405 31.6653 99.4712 31.6653H100.144C105.402 31.6653 109.921 28.487 111.934 23.9248H106.352C104.972 25.8325 102.728 27.0757 100.194 27.0757H99.522C95.3273 27.0757 91.9261 23.6746 91.9261 19.4798C91.9261 19.4486 91.9261 19.4173 91.9261 19.386H112.356ZM99.522 10.1443C102.888 10.1443 105.742 12.3335 106.739 15.3672H92.3053C93.3022 12.3335 96.1561 10.1443 99.522 10.1443Z"/><path fill="currentColor" d="M130.258 5.55078C126.415 5.55078 123.303 6.6845 121.176 8.8151V6.03554H115.566V31.1845H121.176V16.3953C121.176 12.0833 125.008 10.3867 128.299 10.3867C132.13 10.3867 134.761 12.0833 134.761 15.9106V31.1845H140.371V14.7417C140.371 8.45544 135.578 5.55078 130.254 5.55078H130.258Z"/><path fill="currentColor" d="M184.117 5.55078C178.699 5.55078 173.061 8.25997 172.627 13.6744H178.19C178.433 11.4969 181.216 10.1443 184.07 10.1443C187.115 10.1443 190 11.1529 190 13.6744V17.1694C187.491 16.2898 185.258 15.8637 182.749 15.8637C175.059 15.8637 172.221 20.1053 172.221 24.3001C172.221 27.9436 174.472 30.0507 177.623 31.0906C178.777 31.4737 180.051 31.6692 181.38 31.6692C184.52 31.6692 187.764 30.6059 190 28.4362V31.1884H195.56V13.9207C195.56 7.92376 189.778 5.55469 184.117 5.55469V5.55078ZM182.713 27.5839C180.063 27.5839 178.089 26.4229 178.018 24.1007C177.983 22.9318 178.495 21.5909 179.539 20.7582C180.86 19.7027 182.037 19.3938 185.915 19.3938H189.997V21.9115C189.856 25.5511 186.072 27.58 182.713 27.58V27.5839Z"/><path fill="currentColor" d="M158.869 5.55078C155.026 5.55078 151.914 6.6845 149.788 8.8151V6.03554H144.178V31.1845H149.788V16.3953C149.788 12.0833 153.619 10.3867 156.911 10.3867C160.742 10.3867 163.373 12.0833 163.373 15.9106V31.1845H168.983V14.7417C168.983 8.45544 164.19 5.55078 158.865 5.55078H158.869Z"/><path fill="currentColor" d="M163.518 45.9196H164.605C164.675 46.377 165.23 46.9087 166.223 46.9087C167.216 46.9087 167.935 46.3301 167.935 45.3176V44.5201C167.49 45.1104 166.825 45.4388 165.934 45.4388C164.339 45.4388 163.205 44.219 163.205 42.194C163.205 40.1689 164.339 38.9492 165.934 38.9492C166.825 38.9492 167.49 39.2737 167.935 39.8679V39.0704H168.999V45.3215C168.999 46.9634 167.744 47.8547 166.223 47.8547C164.702 47.8547 163.639 47.0103 163.522 45.9235L163.518 45.9196ZM166.219 44.4966C166.942 44.4966 167.654 44.0509 167.931 43.3981V40.986C167.654 40.3331 166.942 39.8875 166.219 39.8875C165.062 39.8875 164.288 40.7671 164.288 42.194C164.288 43.6209 165.062 44.5005 166.219 44.5005V44.4966Z"/><path fill="currentColor" d="M170.977 39.0665H172.04V40.1064C172.509 39.3832 173.248 38.9492 174.018 38.9492H174.26V40.036H174.018C173.052 40.036 172.329 40.5677 172.04 41.1697V45.3215H170.977V39.0704V39.0665Z"/><path fill="currentColor" d="M175.043 42.1901C175.043 40.0908 176.345 38.9453 178.038 38.9453C179.73 38.9453 181.032 40.0908 181.032 42.1901C181.032 44.2894 179.73 45.4349 178.038 45.4349C176.345 45.4349 175.043 44.2894 175.043 42.1901ZM179.941 42.1901C179.941 40.6928 179.12 39.8836 178.034 39.8836C176.947 39.8836 176.126 40.6928 176.126 42.1901C176.126 43.6874 176.947 44.4966 178.034 44.4966C179.12 44.4966 179.941 43.6874 179.941 42.1901Z"/><path fill="currentColor" d="M185.156 44.4965C185.88 44.4965 186.556 44.0117 186.822 43.5778V39.0664H187.885V45.3175H186.822V44.5434C186.341 45.0986 185.602 45.4348 184.82 45.4348C183.491 45.4348 182.6 44.7115 182.6 43.14V39.0625H183.663V42.9249C183.663 44.0117 184.265 44.4926 185.16 44.4926L185.156 44.4965Z"/><path fill="currentColor" d="M190.841 44.5201V47.7296H189.777V39.0665H190.841V39.864C191.286 39.2737 191.951 38.9453 192.842 38.9453C194.433 38.9453 195.571 40.165 195.571 42.1901C195.571 44.2151 194.437 45.4348 192.842 45.4348C191.951 45.4348 191.286 45.1104 190.841 44.5162V44.5201ZM192.553 44.4966C193.71 44.4966 194.484 43.617 194.484 42.1901C194.484 40.7632 193.71 39.8836 192.553 39.8836C191.83 39.8836 191.118 40.3292 190.841 40.9821V43.3942C191.118 44.047 191.83 44.4927 192.553 44.4927V44.4966Z"/></svg>`;
const MARK = `<svg viewBox="0.5 5.5 36.1 25.7" width="300" height="214" aria-hidden="true" style="display:block;color:${INK}"><path fill="currentColor" d="M30.963 13.6744C30.963 11.1529 28.0779 10.1443 25.0325 10.1443C22.1787 10.1443 19.3952 11.4969 19.1529 13.6744H13.5898C14.0277 8.25606 19.6611 5.55078 25.0795 5.55078C30.4978 5.55078 36.5222 7.91985 36.5222 13.9168V31.1845H30.963V13.6744Z"/><path fill="currentColor" d="M34.114 19.6593L30.9669 19.3934H19.1685V31.184H13.5938V27.2512C13.5938 19.8039 17.3624 15.8828 25.0599 15.8828C29.2742 15.8828 31.483 17.0204 34.114 19.6514V19.6553V19.6593Z"/><path fill="currentColor" d="M6.4168 25.2852H0.517578V31.1844H6.4168V25.2852Z"/></svg>`;

// Antenna's capabilities, condensed from the proposal template's appendix.
export const CAPABILITIES = [
  ['Integrated strategy', 'One plan that sets how the whole marketing mix connects: annual priorities, quarterly campaigns and a shared storyline every channel supports.'],
  ['Brand', 'Compass-led diagnostic, then positioning, naming, brand architecture, identity and launch creative.'],
  ['Strategic comms and earned media', 'An annual PR strategy with defined KPIs, a thought-leadership pitching cadence, rapid-response commentary, crisis preparedness and spokesperson training.'],
  ['Executive visibility', 'A spokesperson bench, points of view, bylines, podcasts, speaking and LinkedIn programs.'],
  ['Creative and earned creative', 'Integrated campaigns built around one core idea, plus HOWL earned creative: ideas designed, produced and delivered as media-grabbing moments.'],
  ['Content production', 'Long-form content, reports and thought leadership written in-house and atomized across channels, plus case studies, video and webinars.'],
  ['Web and digital', 'Websites from prototype to build, with SEO and AI search optimization so buyers and AI assistants find the right company.'],
  ['Social media', 'Brand and executive channels on one calendar, with community management and paid.'],
  ['Demand generation and measurement', 'Account-based marketing, paid social and search, and CRM nurture, with one dashboard for share of voice, engagement, qualified traffic and pipeline.'],
];
// How we work, drawn like the approach slide in Antenna's proposals: six
// modules in a hexagon around your team, dashed arrows between them and to
// the centre, on the warm ember texture. Discovery is where this assessment
// already sits.
const ICONS = {
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  bubble: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8 9.5h8M8 12.5h5"/>',
  pencil: '<path d="M4 20l4.2-1L19 8.2 15.8 5 5 15.8z"/><path d="M13.8 7l3.2 3.2"/>',
  layers: '<path d="M12 4l8 4-8 4-8-4z"/><path d="M4 12l8 4 8-4"/><path d="M4 16l8 4 8-4"/>',
  broadcast: '<circle cx="9" cy="12" r="1.6" fill="currentColor"/><path d="M13 8.6a5 5 0 0 1 0 6.8M16 6a8.6 8.6 0 0 1 0 12"/>',
};
export const HOW_WE_WORK = [
  ['Discovery', 'This assessment, plus interviews and desk research to fill any gaps', 'search'],
  ['Strategy', 'A clear strategy for a differentiated, inspiring and understood brand.', 'target'],
  ['Messaging', 'The messaging framework, and the proof behind it.', 'bubble'],
  ['Brand identity', 'Visual and verbal identity, with guidelines.', 'pencil'],
  ['Build', 'Website, campaigns, brand collateral and asset migration', 'layers'],
  ['Launch', 'Internal and external brand launch with an associated campaign', 'broadcast'],
];
export const WHAT_YOU_GET = [
  'A brand strategy leadership can sign off',
  'Positioning and a narrative built for your audiences',
  'A messaging framework every team can use',
  'A visual and verbal identity, with guidelines',
  'A refreshed website and core collateral',
  'Asset migration, if the brand changes',
  'An internal launch for employees and partners',
  'An external launch with an integrated campaign',
  'One plan that orchestrates every channel',
];
const modular = () => {
  // Held to the slide's geometry: span = top to bottom node; the side nodes sit
  // 0.433 of the span out from the centre and 0.25 of it above and below.
  const span = 272, dx = Math.round(span * 0.433), dy = span / 4, S = 38, R = 40;
  const W = 502, H = 372, cx = 251, cy = 64 + span / 2;
  const pos = [[cx, cy - 2 * dy], [cx + dx, cy - dy], [cx + dx, cy + dy], [cx, cy + 2 * dy], [cx - dx, cy + dy], [cx - dx, cy - dy]];
  // A dashed line with a small lime arrowhead at fraction t, pointing from a to b.
  const arrow = ([x1, y1], [x2, y2], t) => { const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t, ang = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI; return `<path d="M -4 -3.5 L 4 0 L -4 3.5 z" fill="${LIME}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"/>`; };
  const trim = ([x1, y1], [x2, y2], d1, d2) => { const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L; return [[x1 + ux * d1, y1 + uy * d1], [x2 - ux * d2, y2 - uy * d2]]; };
  const lines = [];
  pos.forEach((p, i) => {
    const [a, b] = trim(p, pos[(i + 1) % 6], 26, 26);
    lines.push(`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}"/>`, arrow(a, b, 0.5));
    const [c, d] = trim([cx, cy], p, R + 4, 26);
    lines.push(`<line x1="${c[0].toFixed(1)}" y1="${c[1].toFixed(1)}" x2="${d[0].toFixed(1)}" y2="${d[1].toFixed(1)}"/>`, arrow(c, d, 0.78), arrow(d, c, 0.78));
  });
  const nodes = HOW_WE_WORK.map(([t, d, ic], i) => {
    const [x, y] = pos[i];
    const left = i === 4 || i === 5;
    const box = left ? `right:${W - x + S / 2 + 10}px;top:${y - S / 2 - 2}px;width:104px;text-align:right` : `left:${x + S / 2 + 10}px;top:${y - S / 2 - 2}px;width:${i === 0 || i === 3 ? 200 : 104}px`;
    return `<span class="mo-sq" style="left:${x - S / 2}px;top:${y - S / 2}px;width:${S}px;height:${S}px"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[ic]}</svg></span><div class="mo-l" style="${box}"><span class="mo-t">${esc(t)}</span><span class="mo-d">${esc(d)}</span></div>`;
  }).join('');
  const [dxp, dyp] = pos[0];
  const callout = `<div class="mo-call" style="left:${dxp + 8}px;top:0">We usually start here, but we plug in wherever you need us</div><svg width="${W}" height="${H}" aria-hidden="true" style="position:absolute;left:0;top:0;overflow:visible"><path d="M ${dxp + 4} 12 C ${dxp - 6} 12, ${dxp - 6} 22, ${dxp - 6} ${dyp - S / 2 - 18}" fill="none" stroke="${LIME}" stroke-width="1.5"/><path d="M ${dxp - 10.5} ${dyp - S / 2 - 20} L ${dxp - 6} ${dyp - S / 2 - 12} L ${dxp - 1.5} ${dyp - S / 2 - 20}" fill="none" stroke="${LIME}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  return `<div class="mo" style="width:${W}px;height:${H}px"><svg width="${W}" height="${H}" aria-hidden="true" style="position:absolute;left:0;top:0"><g stroke="rgba(255,255,255,0.55)" stroke-width="1.2" stroke-dasharray="4 4" fill="none">${lines.filter(l => l.startsWith('<line')).join('')}</g>${lines.filter(l => !l.startsWith('<line')).join('')}<circle cx="${cx}" cy="${cy}" r="${R}" fill="rgba(255,255,255,0.16)"/></svg><div class="mo-c" style="left:${cx - R}px;top:${cy - R}px;width:${2 * R}px;height:${2 * R}px">Your<br>team</div>${nodes}${callout}</div>`;
};
export const FOUNDATIONS = [
  ['Relevance', 'You speak to what your audiences need now.'],
  ['Authenticity', 'What you say matches what you do.'],
  ['Trust', 'People believe you, and your claims hold up.'],
  ['Reputation', 'You are known and respected for the right things.'],
];
// What each maturity stage means, in a line each (from MATURITY_STAGES).
export const STAGE_LINES = {
  'Pre-Foundational': 'Largely invisible or incoherent to its audiences.',
  Foundational: 'Some elements in place, but execution is inconsistent.',
  Establishing: 'Identity forming. Functional, not yet distinctive.',
  Differentiating: 'Stands out on purpose. Noticed and remembered.',
  Leading: 'Shapes the narratives and standards of its category.',
  Transforming: 'Redefines what audiences expect of every brand in the space.',
};
// Recognition shown on the cover, under the one-team line.
export const AWARDS = [
  ['Winner: RGD Social Good Branding Awards', 'award-rgd.png', 'RGD Branding Awards 2026 winner'],
  ['Recognized by the World Brand Design Society', 'award-wbds.png', 'World Brand Design Society Awards'],
];
export const SECTORS = ['Climate and clean energy', 'Real estate and placemaking', 'Health and wellness', 'B2B technology', 'Consumer and impact brands'];
export const ATTRIBUTE_LINES = { AWAKE: 'leads the conversation', AWARE: 'knows its audiences', REFLECTIVE: 'lives what it claims', ATTENTIVE: 'excellent at every touchpoint', COGENT: 'smart, insight-led marketing', SENTIENT: 'moves people to act', VISIONARY: 'stands for a better future', INTENTIONAL: 'has the substance to be taken seriously' };

// ── The outside-in tiles, only for what the assessment holds ──
function outsideTiles(o = {}, conv = null, audit = null) {
  const tiles = [];
  if (audit?.scores) {
    const weakest = audit.weakest.map(id => audit.scores.find(x => x.id === id)).filter(Boolean);
    tiles.push({ k: 'Website copy audit', fig: `${audit.overall}`, suffix: '/10', lede: 'How well your website explains who you are, why you matter, why you are different and why to believe you.', body: barRows(weakest.map(x => ({ label: x.label, value: x.score, strong: false })), { max: 10, w: null }) });
  }
  if (o.category?.share) {
    const cv = o.category;
    const ents = [...cv.entities].sort((x, y) => (cv.share[y.id]?.pct || 0) - (cv.share[x.id]?.pct || 0)).slice(0, 5);
    tiles.push({ k: 'Category visibility', fig: `${cv.share.brand?.pct ?? 0}%`, lede: 'How often you are named when buyers ask about your market without naming a company.', body: bars(ents.map(e => ({ label: e.name, value: cv.share[e.id]?.pct || 0, strong: e.id === 'brand' })), { unit: '%', max: Math.max(1, ...ents.map(e => cv.share[e.id]?.pct || 0)), w: null }) });
  }
  if (o.shareOfSearch?.brands?.length) {
    const t = o.shareOfSearch;
    tiles.push({ k: 'Share of search', fig: t.measurable ? `${t.brands[0].share}%` : '-', lede: `Your share of Google search interest against named competitors, ${t.geo || 'worldwide'}, over twelve months.`, body: bars(t.brands.slice(0, 5).map((b, i) => ({ label: b.term, value: b.share, strong: i === 0 })), { unit: '%', w: null }) });
  }
  if (conv?.index != null) {
    tiles.push({ k: 'AI engines agree', fig: `${conv.index}`, suffix: '/100', lede: `How closely ${conv.engineKeys.length} AI engines agree when they describe you. 100 means they say the same thing.`, body: bars(conv.points.filter(p => p.mean != null).slice(0, 5).map(p => ({ label: p.label, value: Math.round(p.mean * 10), note: p.agreement === 'diverge' ? 'Split' : p.agreement === 'mixed' ? 'Mixed' : 'Agree' })), { w: null }) });
  }
  if (o.aiAccuracy) {
    const a = o.aiAccuracy;
    tiles.push({ k: 'AI accuracy', fig: `${a.errors.length}`, lede: a.errors.length ? 'Things the AI engines get wrong or out of date about you, checked against your own website.' : 'The AI engines describe you the way your website does.', body: a.errors.slice(0, 3).map(e => `<p class="tile-li"><b>${esc({ wrong: 'Wrong', outdated: 'Out of date', confused: 'Mix-up' }[e.kind] || 'Wrong')}.</b> ${esc(clip(e.claim, 110))}</p>`).join('') });
  }
  if (o.readiness) {
    const r = o.readiness;
    tiles.push({ k: 'AI readiness', fig: `${r.score}`, suffix: '/100', lede: 'Whether your site lets AI engines read it and tells them clearly who you are.', body: r.items.filter(i => i.status !== 'pass').slice(0, 3).map(i => `<p class="tile-li"><b>${esc(i.label)}.</b> ${esc(clip(i.detail, 90))}</p>`).join('') || '<p class="tile-li">Every check passed.</p>' });
  }
  if (o.greenClaims) {
    const g = o.greenClaims;
    tiles.push({ k: 'Green claims risk', fig: `${g.counts.high}`, suffix: ' high', lede: 'Sustainability claims on your site, screened against FTC, EU and UK rules. A risk screen, not legal advice.', body: `<p class="tile-li">${g.counts.high} high, ${g.counts.medium} medium and ${g.counts.low} low risk.</p>${g.claims.filter(c => c.risk === 'high').slice(0, 2).map(c => `<p class="tile-li">“${esc(clip(c.quote, 90))}”</p>`).join('')}` });
  }
  if (o.timeline) {
    tiles.push({ k: 'Purpose over time', fig: { stable: 'Stable', evolving: 'Evolving', shifted: 'Shifted', unclear: 'Unclear' }[o.timeline.stability] || 'Unclear', lede: clip(o.timeline.summary, 150), body: '' });
  }
  if (o.proof) {
    const regs = (o.proof.registries || []).filter(r => r.status === 'verified').length + (o.proof.certifications || []).length;
    tiles.push({ k: 'Third-party proof', fig: `${regs}`, suffix: ' verified', lede: clip(o.proof.verdict, 150) || 'Independent registries and certifications behind your claims.', body: '' });
  }
  return tiles.slice(0, 6);
}

// ── Against the competitors: one row per company, from every source that names them ──
// The view from outside page is held back while it is rethought (v5.10.1).
export const SHOW_OUTSIDE = false;

export function compareRows(input) {
  const o = input.outsideIn || {};
  const audit = input.copyAudit;
  const rows = [];
  const key = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const find = (name) => {
    const k = key(name);
    if (!k) return null;
    let r = rows.find(x => x.k === k || (k.length > 3 && x.k.length > 3 && (x.k.startsWith(k) || k.startsWith(x.k))));
    if (!r) { r = { k, name: String(name).trim(), brand: false }; rows.push(r); }
    return r;
  };
  const b = find(input.brandName); b.brand = true;
  if (o.shareOfSearch?.measurable && o.shareOfSearch.brands?.length) o.shareOfSearch.brands.forEach((x, i) => { const r = i === 0 ? b : find(x.term); if (r) r.search = x.share; });
  if (o.category?.share) o.category.entities.forEach(e => { const r = e.id === 'brand' ? b : find(e.name); if (r) r.ai = o.category.share[e.id]?.pct ?? 0; });
  (audit?.competitors || []).forEach(c => { const r = find(c.name); if (r) { r.positioning = clientVoice(c.positioning); r.contrast = clientVoice(c.contrast); } });
  if (audit?.centralProposition) b.positioning = clientVoice(audit.centralProposition);
  return rows.length > 1 ? [b, ...rows.filter(r => !r.brand).slice(0, 5)] : [];
}

const tenetChip = (id) => {
  const l = levelLabel(id);
  const st = id === 'breaking' ? `background:${LIME};color:${INK}` : id === 'surfacing' ? `background:#FFFFFF;border:1px solid ${INK};color:${INK}` : `background:#ECEBE7;color:${SLATE}`;
  return `<span style="align-self:flex-start;${st};padding:2px 7px;font-size:9px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase">${esc(l)}</span>`;
};

// ── The document ──
// The back page's contact line: the signed-in assessor's email, or Paul's.
export { DEFAULT_CONTACT };
export function draftHtml({ input, draft, origin = '', assessor = null, contact = null, date = new Date(), version = null }) {
  const A = (f) => `${origin}/report-draft/${f}`;
  const month = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const brand = esc(input.brandName);
  const stage = getMaturityStage(input.overall);
  const next = MATURITY_STAGES.find(s => s.min > input.overall);
  const header = (label) => `<div class="hd">${LOGO(30)}<div class="hd-r"><span class="lbl" style="color:${SLATE}">${brand}</span><span class="vr"></span><span class="lbl">${esc(label)}</span></div></div>`;
  const footer = (n) => `<div class="ft"><span>Antenna Group · Conscious Compass assessment · ${brand} · ${esc(month)}</span><span class="ft-n">${n}</span></div>`;
  const page = (n, label, inner) => `<section class="pg">${header(label)}<div class="bd"><div class="bdi">${inner}</div></div>${footer(n)}</section>`;
  const ed = (tag, text, attrs = '') => `<${tag} contenteditable="true" ${attrs}>${esc(text)}</${tag}>`;
  const sorted = ATTRIBUTES.map(a => ({ a, sc: Number(input.scores?.[a.id]?.score) || 0 })).sort((x, y) => y.sc - x.sc);
  const topTwo = new Set(sorted.slice(0, 2).map(x => x.a.id));
  const tiles = outsideTiles(input.outsideIn || {}, input.convergence, input.copyAudit);
  const tilesLeft = () => tiles.filter(t => !shown.has(t.k));

  const o = input.outsideIn || {};
  const audit = input.copyAudit?.scores ? input.copyAudit : null;
  const conv = input.convergence?.engineKeys?.length >= 2 ? input.convergence : null;
  const thesis = input.sustainability?.present ? input.sustainability : null;
  const green = o.greenClaims?.claims?.length ? o.greenClaims : null;
  const cmp = compareRows(input);
  // The Impact Voice Index replaces the sustainability page when run (v5.11.0).
  const iv = input.impactVoice?.tests ? input.impactVoice : null;
  const has = { iv: !!iv, outside: SHOW_OUTSIDE, ai: !!(draft.aiViews?.length || draft.aiSynthesis || conv || o.aiAccuracy || draft.reddit), web: !!audit, web2: !!(audit?.recommendations?.length || audit?.copy?.length), sus: !iv && !!(thesis || green) };
  // The pages this assessment can fill, numbered in order (cover is 1).
  const plan = [['compass', 'The Compass'], ['score', 'Your score'], ['attrs', 'Eight attributes'], ['found', 'What we found'], ...(has.outside ? [['outside', 'From outside']] : []),
    ...(has.ai ? [['ai', 'What AI says']] : []), ...(has.web ? [['web', 'Your website']] : []), ...(has.web2 ? [['web2', 'Sharpen it']] : []), ...(has.iv ? [['iv', 'Impact voice'], ['iv2', 'Make it heard']] : has.sus ? [['sus', 'Sustainability']] : []),
    ['recs', 'What to do'], ['stories', 'Story ideas'], ['caps', 'About Antenna']];
  const num = Object.fromEntries(plan.map(([id], i) => [id, i + 2]));
  const contents = plan.map(([id, t]) => [t, num[id]]);
  // Tiles the dedicated pages and the comparison already show are not repeated.
  const shown = new Set([
    ...(cmp.some(r => r.search != null) ? ['Share of search'] : []), ...(cmp.some(r => r.ai != null) ? ['Category visibility'] : []),
    ...(has.ai ? ['AI engines agree', 'AI accuracy'] : []), ...(has.web ? ['Website copy audit'] : []), ...(has.sus ? ['Green claims risk'] : []),
  ]);
  const coherence = campaignCoherenceView(input.scores?.campaignCoherence, { showCampaigns: false, showConfidence: false });

  const cover = `<section class="pg" style="background:${SAND}">
<div style="position:absolute;left:48px;right:48px;top:44px;display:flex;justify-content:space-between;align-items:center">${LOGO(37)}<span class="lbl" style="color:${SLATE}">${esc(month)}</span></div>
<img src="${A('tile-hand.jpg')}" alt="" style="position:absolute;left:528px;top:112px;width:120px;height:120px">
<span style="position:absolute;left:648px;top:112px;width:120px;height:120px;background:${LIME}"></span>
<img src="${A('tile-plaza.jpg')}" alt="" style="position:absolute;left:408px;top:232px;width:120px;height:120px">
<img src="${A('tile-stairs.jpg')}" alt="" style="position:absolute;left:648px;top:232px;width:120px;height:120px">
<img src="${A('tile-mirror.jpg')}" alt="" style="position:absolute;left:288px;top:352px;width:120px;height:120px">
<span style="position:absolute;left:408px;top:352px;width:120px;height:120px;background:${LIME}"></span>
<span style="position:absolute;left:528px;top:352px;width:120px;height:120px;background:${INK}"></span>
<img src="${A('tile-portrait.jpg')}" alt="" style="position:absolute;left:168px;top:472px;width:120px;height:120px">
<img src="${A('tile-crossing.jpg')}" alt="" style="position:absolute;left:528px;top:472px;width:120px;height:120px">
<span style="position:absolute;left:648px;top:472px;width:120px;height:120px;background:${LIME}"></span>
<div style="position:absolute;left:48px;top:112px;width:330px;display:flex;flex-direction:column;gap:10px"><span class="lbl" style="color:${SLATE}">Integrated marketing and communications</span><span style="font-size:13px;line-height:1.5;color:#353E48">Strategy, brand, creative, web, earned media and performance marketing, from one team.</span>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:10px">${AWARDS.map(([cap, img, alt]) => `<div style="display:flex;flex-direction:column;gap:7px"><span style="font-size:10.5px;font-weight:600;line-height:1.3">${esc(cap)}</span><img src="${A(img)}" alt="${esc(alt)}" style="width:100%;height:auto;object-fit:contain"></div>`).join('')}</div></div>
<div style="position:absolute;left:48px;top:${contents.length > 8 ? 600 : 660}px;width:720px;display:flex;flex-direction:column;gap:14px">
<div style="display:flex;align-items:center;gap:12px"><span style="background:${LIME};padding:5px 10px;font-size:13px;font-weight:600">Conscious Compass</span><span class="lbl" style="color:${SLATE}">Brand assessment</span></div>
<h1 style="font-size:54px;line-height:1.02;font-weight:600;letter-spacing:-0.025em">${brand}</h1>
${ed('p', draft.coverLine, 'style="font-size:20px;line-height:1.35;font-weight:300;max-width:620px"')}
<p style="font-size:13px;color:${SLATE}">Prepared for ${brand}${assessor ? ` by ${esc(assessor)}` : ''} · ${esc(month)}</p>
</div>
<div style="position:absolute;left:48px;right:48px;bottom:48px;display:flex;flex-direction:column;gap:12px"><span class="lbl" style="color:${SLATE}">In this report</span>
<div style="display:grid;grid-template-columns:repeat(${contents.length > 8 ? 6 : contents.length},minmax(0,1fr));gap:12px 12px">${contents.map(([t, n]) => `<div style="display:flex;flex-direction:column;gap:6px;border-top:2px solid ${INK};padding-top:10px"><span style="font-size:13.5px;font-weight:600;line-height:1.2;min-height:34px">${esc(t)}</span><span style="font-size:10.5px;color:${SLATE}">Page ${n}</span></div>`).join('')}</div></div>
</section>`;

  const compass = page(num.compass, 'The Conscious Compass', `
<div class="ph"><span class="lbl" style="color:${SLATE}">What the Compass is</span>
<h1 class="h1">How you show up means something.</h1>
<p class="lede">The Conscious Compass is Antenna Group's proprietary brand diagnostic. It measures the four foundations of an effective brand through eight conscious attributes, and shows where to act to grow your impact.</p></div>
<div class="sec"><span class="sec-t">Four foundations</span><span class="sec-m">The benefits a brand can target, informed by the eight attributes</span></div>
<div class="g4">${FOUNDATIONS.map(([t, d]) => `<div class="fnd"><span class="fnd-t">${esc(t)}</span><span class="fnd-d">${esc(d)}</span></div>`).join('')}</div>
<div class="sec"><span class="sec-t">Judged by eight conscious attributes</span><span class="sec-m">Each scored out of 100</span></div>
<div class="g4">${ATTRIBUTES.map(a => `<div class="att0"><span class="att0-t">${esc(a.name)}</span><span class="att0-d">${esc(ATTRIBUTE_LINES[a.id] || a.fullName)}</span></div>`).join('')}</div>
<div class="sec"><span class="sec-t">How we read a brand</span></div>
<p style="font-size:12px;line-height:1.5;max-width:700px">Each assessment reads the brand from the outside in: its website, its social and other channels, what six AI engines say about it, its earned media, search behavior, third-party proof and the claims it makes. Every score traces back to a quote, a search, an answer or a source.</p>
<div class="tx-sky proof">${[[input.counts?.checks ?? CHECK_COUNTS.checks, 'evidence checks'], [input.counts?.signals ?? 154, 'signals'], [6, 'AI engines'], [input.counts?.sources ?? CHECK_COUNTS.sources, 'live data sources']].map(([n, l]) => `<div><span class="proof-n">${n}</span><span class="proof-l">${esc(l)}</span></div>`).join('')}</div>
<div class="sec"><span class="sec-t">What the scores mean</span><span class="sec-m">Six stages of brand maturity</span></div>
<div class="g3">${MATURITY_STAGES.map(st => `<div class="stg${st.name === stage.name ? ' on' : ''}"><span class="stg-t">${esc(st.name)}</span><span class="stg-r">${st.min} to ${st.max}</span><span class="stg-d">${esc(STAGE_LINES[st.name] || '')}</span></div>`).join('')}</div>`);

  const lensTiles = (input.lenses || []).map(l => `<div style="border-top:3px solid ${LIME};padding-top:6px;display:flex;flex-direction:column;gap:3px"><span style="font-size:22px;font-weight:600;line-height:1">${l.score}</span><span style="font-size:8.5px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:rgba(255,255,255,0.75)">${esc(l.name)}</span></div>`).join('');
  const avg = input.benchmark?.avg ?? null;
  const target = next ? next.min : 100;
  const score = page(num.score, 'Your score', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Your Conscious Compass score</span>
${ed('h1', draft.headline, 'class="h1" style="font-size:32px"')}</div>
<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:22px 24px;display:grid;grid-template-columns:270px 1fr;column-gap:20px;align-items:center">
<div style="display:flex;flex-direction:column;gap:10px">
<span class="lbl" style="color:${LIME}">Overall score</span>
<div style="display:flex;align-items:baseline;gap:8px"><span style="font-size:76px;font-weight:600;letter-spacing:-0.03em;line-height:0.9">${input.overall}</span><span style="font-size:16px;color:rgba(255,255,255,0.75)">/ 100</span><span style="margin-left:auto;background:${LIME};color:${INK};padding:3px 7px;font-size:9px;font-weight:700;letter-spacing:0.1em">${esc(stage.name.toUpperCase())}</span></div>
<div style="position:relative;height:8px;margin-top:26px;background:rgba(255,255,255,0.16)">
<div style="position:absolute;left:0;top:0;bottom:0;width:${input.overall}%;background:${LIME}"></div>
${avg != null ? `<div style="position:absolute;left:${avg}%;top:-5px;bottom:-5px;width:2px;background:#FFFFFF"></div>` : ''}
<div style="position:absolute;left:${target}%;top:-5px;bottom:-5px;width:3px;margin-left:-1px;background:${LIME}"></div>
<span style="position:absolute;left:${Math.min(target, 88)}%;top:-21px;transform:translateX(-50%);white-space:nowrap;font-size:9px;font-weight:700;letter-spacing:0.08em;color:${LIME}">NEXT STAGE ${target}</span>
</div>
<span style="font-size:9.5px;color:rgba(255,255,255,0.75)">${next ? `${esc(next.name)} begins at ${target} (yellow).` : 'The top stage.'}${avg != null ? ` ${esc(input.benchmark.label)} ${avg} (white).` : ''}</span>
${lensTiles ? `<span class="lbl" style="color:${LIME};margin-top:6px">The four foundations</span>
<div style="display:grid;grid-template-columns:repeat(${Math.max(1, (input.lenses || []).length)},minmax(0,1fr));gap:8px">${lensTiles}</div>
<span style="font-size:9.5px;line-height:1.45;color:rgba(255,255,255,0.8)">Our eight attributes inform these four foundations: the benefits we can target and strive towards to enhance the impact and potential of your brand.</span>` : ''}
</div>
<div style="display:flex;justify-content:center">${radarSvg(input.scores, { size: 330, dark: true, avg })}</div>
</div>
<div class="sec"><span class="sec-t">In summary</span></div>
${ed('p', draft.summary, 'style="font-size:14px;line-height:1.5;font-weight:300;max-width:720px"')}
<div class="glance">
<div><span class="lbl" style="color:${SLATE}">Strongest attribute</span><span class="gl-f">${esc(sorted[0].a.name)} <b>${sorted[0].sc}</b></span><span class="gl-d">${esc(sorted[0].a.fullName)}</span></div>
<div><span class="lbl" style="color:${SLATE}">Biggest gap</span><span class="gl-f">${esc(sorted.at(-1).a.name)} <b>${sorted.at(-1).sc}</b></span><span class="gl-d">${esc(sorted.at(-1).a.fullName)}</span></div>
<div><span class="lbl" style="color:${SLATE}">${input.benchmark ? 'Against your sector' : 'To the next stage'}</span><span class="gl-f"><b>${input.benchmark ? `${input.overall - input.benchmark.avg > 0 ? '+' : ''}${input.overall - input.benchmark.avg}` : next ? next.min - input.overall : 0}</b> ${input.benchmark ? 'points' : 'points'}</span><span class="gl-d">${input.benchmark ? `${esc(input.benchmark.label)} ${input.benchmark.avg}` : next ? `${esc(next.name)} begins at ${next.min}` : 'The top stage'}</span></div>
</div>
<div class="sec"><span class="sec-t">Where you sit on the maturity scale</span><span class="sec-m">${esc(stage.name)} · ${input.overall} of 100</span></div>
${maturityStrip(input.overall)}
<p style="font-size:11px;line-height:1.45;color:${SLATE};max-width:720px">${esc(stage.description)}</p>`);

  const attrs = page(num.attrs, 'The eight attributes', `
<div class="ph"><span class="lbl" style="color:${SLATE}">The eight attributes</span>
<h1 class="h1">What drives each score.</h1>
<p class="lede">Together they show whether a brand leads its category, earns trust, is authentic, uses data, connects emotionally and has purpose. Your two strongest are marked.</p></div>
<div class="g2">${ATTRIBUTES.map(a => {
    const sc = Number(input.scores?.[a.id]?.score) || 0;
    return `<div class="att"><div class="att-h"><span class="att-t">${esc(a.name)}</span><span class="att-n"${topTwo.has(a.id) ? ` style="background:${LIME};padding:1px 5px"` : ''}>${sc}</span></div><span class="att-s">${esc(a.fullName)} · ${esc(getMaturityStage(sc).name)}</span><span class="att-b"><span style="width:${sc}%"></span></span>${ed('p', draft.attributes[a.id].drives, 'class="att-d"')}${draft.attributes[a.id].move ? `<p class="att-m"><b>To raise it:</b> <span contenteditable="true">${esc(draft.attributes[a.id].move)}</span></p>` : ''}</div>`;
  }).join('')}</div>
`);

  const found = page(num.found, 'What we found', `
<div class="ph"><span class="lbl" style="color:${SLATE}">What we found</span>
<h1 class="h1">What is working, and what holds you back.</h1></div>
<div class="g2c">
<div><div class="sec"><span class="sec-t">Strengths to build on</span></div>${draft.strengths.map((x, i) => `<div class="pt"><span class="pt-n" style="background:${LIME}">${i + 1}</span><div>${ed('p', x.title, 'class="pt-t"')}${ed('p', x.text, 'class="pt-d"')}${x.soWhat ? ed('p', x.soWhat, 'class="pt-w"') : ''}</div></div>`).join('')}</div>
<div><div class="sec"><span class="sec-t">Priorities to address</span></div>${draft.priorities.map((x, i) => `<div class="pt"><span class="pt-n" style="background:${INK};color:#FFFFFF">${i + 1}</span><div>${ed('p', x.title, 'class="pt-t"')}${ed('p', x.text, 'class="pt-d"')}${x.soWhat ? ed('p', x.soWhat, 'class="pt-w"') : ''}</div></div>`).join('')}</div>
</div>
${coherence ? `<div class="sec"><span class="sec-t">How joined-up your marketing is</span><span class="sec-m">Campaign coherence · ${esc(coherence.kicker)}</span></div>
<div class="coh">${coherence.scale.map(st => `<div class="coh-s${st.state === 'current' ? ' on' : st.state === 'reached' ? ' done' : ''}"><span>${st.n}</span><span>${esc(st.name)}</span></div>`).join('')}</div>
<div class="g2c" style="gap:24px">
<div style="display:flex;flex-direction:column;gap:4px"><span class="lbl" style="color:${SLATE}">${esc(coherence.name)}: ${esc(coherence.definition)}</span>${ed('p', coherence.verdict, 'style="font-size:13px;line-height:1.45;font-weight:500"')}</div>
${(() => { const nx = coherence.notes.find(n => /^To reach/.test(n.label)); return nx ? `<div style="display:flex;flex-direction:column;gap:4px;border-left:3px solid ${LIME};padding-left:12px"><span class="lbl" style="color:${SLATE}">${esc(nx.label)}</span>${ed('p', nx.text, 'style="font-size:11.5px;line-height:1.45"')}</div>` : '<div></div>'; })()}
</div>` : `<div class="sec"><span class="sec-t">The four foundations</span><span class="sec-m">Out of 100</span></div>
<div class="g4">${(input.lenses || []).map(l => `<div class="lens"><div style="display:flex;justify-content:space-between;align-items:baseline"><span class="lens-t">${esc(l.name)}</span><span class="lens-n">${l.score}</span></div><span class="att-b"><span style="width:${l.score}%"></span></span><span class="lens-d">${esc((FOUNDATIONS.find(f => f[0] === l.name) || [])[1] || '')}</span></div>`).join('')}</div>`}
${draft.opportunity ? `<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:20px 24px;display:grid;grid-template-columns:170px 1fr;gap:20px;align-items:start"><span class="lbl" style="color:${LIME};padding-top:4px">The biggest opportunity</span>${ed('p', draft.opportunity, 'style="font-size:17px;line-height:1.4;font-weight:500"')}</div>` : ''}`);

  const outside = !has.outside ? '' : page(num.outside, 'The view from outside', `
<div class="ph"><span class="lbl" style="color:${SLATE}">The view from outside</span>
<h1 class="h1">How you show up beyond your own channels.</h1>
${draft.outside ? ed('p', draft.outside, 'class="lede"') : '<p class="lede">What buyers, search engines and AI engines see when they look for you or your category.</p>'}</div>
${cmp.length ? (() => {
  const cols = [cmp.some(r => r.search != null) && ['search', 'Share of search', '%'], cmp.some(r => r.ai != null) && ['ai', 'Named in AI answers', '%']].filter(Boolean);
  const pos = cmp.some(r => r.positioning);
  const max = Object.fromEntries(cols.map(([k]) => [k, Math.max(1, ...cmp.map(r => r[k] || 0))]));
  return `<div class="sec"><span class="sec-t">Against your competitors</span><span class="sec-m">${esc(cols.map(c => c[1]).join(' · '))}${pos ? `${cols.length ? ' · ' : ''}positioning` : ''}</span></div>
${draft.compareLede ? ed('p', draft.compareLede, 'style="font-size:12.5px;line-height:1.45;max-width:720px"') : ''}
<div class="cmp" style="grid-template-columns:150px ${cols.map(() => '118px').join(' ')} ${pos ? 'minmax(0,1fr)' : ''}"><span class="cmp-h">Company</span>${cols.map(c => `<span class="cmp-h">${esc(c[1])}</span>`).join('')}${pos ? '<span class="cmp-h">How they position themselves</span>' : ''}
${cmp.map(r => `<span class="cmp-n${r.brand ? ' b' : ''}">${esc(r.name)}</span>${cols.map(([k]) => r[k] == null ? '<span class="cmp-v" style="color:#8A959C">Not measured</span>' : `<span class="cmp-v"><span class="cmp-bar"><span style="width:${((r[k] || 0) / max[k] * 100).toFixed(0)}%;background:${r.brand ? INK : '#A9AEB3'}"></span></span><b>${r[k]}%</b></span>`).join('')}${pos ? `<span class="cmp-p">${esc(clip(r.positioning, 130)) || '<span style="color:#8A959C">Not reviewed</span>'}</span>` : ''}`).join('')}</div>`;
})() : ''}
${tilesLeft().length ? `<div class="tiles">${tilesLeft().map(t => `<div class="tile"><span class="lbl" style="color:${SLATE}">${esc(t.k)}</span><div style="display:flex;align-items:baseline;gap:6px"><span class="tile-f">${esc(t.fig)}</span>${t.suffix ? `<span style="font-size:13px;color:${SLATE}">${esc(t.suffix)}</span>` : ''}</div><p class="tile-l">${esc(t.lede)}</p>${t.body}</div>`).join('')}</div>` : cmp.length ? '' : `<div class="tile" style="margin-top:8px"><p class="tile-l">This assessment did not include the view from outside.</p></div>`}
${draft.implications.length ? `<div style="background:${SAND};padding:16px 20px;display:flex;flex-direction:column;gap:8px"><span class="lbl" style="color:${SLATE}">What this means for you</span>${draft.implications.map((x, i) => `<div style="display:flex;gap:12px;align-items:baseline"><span style="font-size:15px;font-weight:600">${i + 1}</span>${ed('p', x, 'style="font-size:12.5px;line-height:1.45"')}</div>`).join('')}</div>` : ''}`);

  const aiPage = !has.ai ? '' : page(num.ai, 'What AI tells your buyers', `
<div class="ph"><span class="lbl" style="color:${SLATE}">What AI tells your buyers</span>
<h1 class="h1">What AI says about you.</h1>
${ed('p', draft.aiLede || 'More buyers now ask AI assistants before they ask a supplier. This is what the main engines say when they are asked about you.', 'class="lede"')}</div>
${draft.aiSynthesis || draft.aiViews.length ? `<div class="sec"><span class="sec-t">What the engines conclude</span><span class="sec-m">${draft.aiViews.length ? `${draft.aiViews.length} AI engines` : ''}</span></div>
${draft.aiSynthesis ? ed('p', draft.aiSynthesis, 'style="font-size:13.5px;line-height:1.5;font-weight:500;max-width:720px"') : ''}
${draft.aiViews.length ? `<div class="aic">${draft.aiViews.map(v => `<span class="aic-e">${esc(v.engine)}</span>${ed('p', v.concludes, 'class="aic-t"')}`).join('')}</div>` : ''}` : ''}
${draft.reddit ? `<div style="background:${SAND};padding:14px 18px;display:grid;grid-template-columns:150px 1fr;gap:18px;align-items:start"><div style="display:flex;flex-direction:column;gap:6px"><span class="lbl" style="color:${SLATE}">What Reddit says</span><span class="tag" style="background:${draft.reddit.tone === 'positive' ? LIME : draft.reddit.tone === 'negative' ? INK : '#FFFFFF'};color:${draft.reddit.tone === 'negative' ? '#FFFFFF' : INK};border:1px solid ${INK}">${esc({ positive: 'Positive', mixed: 'Mixed', negative: 'Critical', quiet: 'Little discussion' }[draft.reddit.tone])}</span></div>${ed('p', draft.reddit.summary, 'style="font-size:12.5px;line-height:1.5"')}</div>` : ''}
${conv ? (() => {
  const pts = conv.points.filter(p => p.n > 0).slice(0, 9);
  const names = Object.fromEntries(AI_ENGINES.map(e => [e.key, e.name]));
  // One ramp in Antenna's red, light to full (sequential: higher is
  // stronger), square and unoutlined, with the engine average as a bar and
  // agreement as a flat label.
  const RAMP = ['#FBE4E2', '#F6BDB8', '#F08F87', '#EC6258', '#E83B30'];
  const shade = (v) => RAMP[Math.min(4, Math.floor(v / 2.01))];
  const avg = (k) => { const v = pts.map(p => p.scores[k]).filter(x => x != null); return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length * 10) / 10 : null; };
  const chip = (a) => a === 'diverge' ? `<span class="hm-chip" style="background:${INK};color:#FFFFFF">Split</span>` : a === 'mixed' ? `<span class="hm-chip" style="background:${SAND}">Mixed</span>` : a ? `<span class="hm-chip" style="background:${LIME}">Agree</span>` : '';
  const cols = `170px repeat(${conv.engineKeys.length},minmax(0,1fr)) 112px 58px`;
  return `<div class="sec"><span class="sec-t">How each engine rates you</span><span class="sec-m">Out of 10, question by question · agreement ${conv.index ?? '-'}/100</span></div>
<div class="hm" style="grid-template-columns:${cols}"><span></span>${conv.engineKeys.map(k => `<span class="hm-h">${esc(names[k] || k)}</span>`).join('')}<span class="hm-h" style="text-align:left">Average</span><span class="hm-h">Engines</span>
${pts.map(p => `<span class="hm-l">${esc(p.label)}</span>${conv.engineKeys.map(k => { const v = p.scores[k]; return v == null ? '<span class="hm-c" style="background:#F4F3F0;color:#8A959C">-</span>' : `<span class="hm-c" style="background:${shade(v)}">${v}</span>`; }).join('')}<span class="hm-a"><span class="hm-t"><span style="width:${((p.mean ?? 0) * 10).toFixed(0)}%"></span></span><b>${p.mean ?? '-'}</b></span><span class="hm-g">${chip(p.agreement)}</span>`).join('')}
<span class="hm-l hm-ol">Overall</span>${conv.engineKeys.map(k => { const v = avg(k); return `<span class="hm-c hm-o" style="background:${v == null ? '#F4F3F0' : shade(v)}">${v ?? '-'}</span>`; }).join('')}<span class="hm-ol"></span><span class="hm-ol"></span></div>
<div class="hm-k"><span>Lower</span>${RAMP.map(c => `<i style="background:${c}"></i>`).join('')}<span>Higher</span><span style="margin-left:14px">Agree: the engines give similar scores. Split: they disagree widely.</span></div>`;
})() : ''}
${o.aiAccuracy?.errors?.length ? `<div class="sec"><span class="sec-t">What they get wrong</span><span class="sec-m">Checked against your own website</span></div>
${o.aiAccuracy.errors.slice(0, 2).map(e => `<div class="acc"><span class="tag" style="background:${e.severity === 'high' ? INK : LIME};color:${e.severity === 'high' ? '#FFFFFF' : INK}">${esc({ wrong: 'Wrong', outdated: 'Out of date', confused: 'Mix-up' }[e.kind] || 'Wrong')}</span><div style="display:flex;flex-direction:column;gap:3px"><p style="font-size:12.5px;font-weight:600;line-height:1.35">${esc(clip(clientVoice(e.claim), 160))}</p>${e.engineQuote ? `<p style="font-size:11px;line-height:1.4"><b>AI says:</b> “${esc(clip(e.engineQuote, 170))}”</p>` : ''}${e.siteQuote ? `<p style="font-size:11px;line-height:1.4;color:${SLATE}"><b style="color:${INK}">Your website says:</b> “${esc(clip(e.siteQuote, 170))}”</p>` : ''}</div></div>`).join('')}` : ''}
${draft.aiIdeal || audit?.centralProposition ? `<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:20px 24px;display:grid;grid-template-columns:170px 1fr;gap:20px;align-items:start"><span class="lbl" style="color:${LIME};padding-top:4px">What you would want them to say</span>${ed('p', draft.aiIdeal || clientVoice(audit.centralProposition), 'style="font-size:17px;line-height:1.4;font-weight:500"')}</div>` : ''}`);

  const P = audit?.positioning || {};
  const IMPACT = { high: 3, medium: 2, low: 1 };
  const recsSorted = [...(audit?.recommendations || [])].sort((x, y) => (IMPACT[y.impact] || 0) - (IMPACT[x.impact] || 0));
  const webPage = !has.web ? '' : page(num.web, 'Your website and messaging', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Your website and messaging</span>
<h1 class="h1">What your website says about you.</h1>
${ed('p', draft.webLede || clip(clientVoice(audit.summary), 340), 'class="lede"')}</div>
<div class="g2c" style="gap:16px">
<div style="background:${SAND};padding:16px 18px;display:flex;flex-direction:column;gap:7px"><span class="lbl" style="color:${SLATE}">Your proposition today</span><p style="font-size:15px;line-height:1.35;font-weight:600">“${esc(clip(clientVoice(audit.centralProposition), 200))}”</p>${audit.propositionVerdict ? `<p style="font-size:11px;line-height:1.45;color:#353E48">${esc(clip(clientVoice(audit.propositionVerdict), 240))}</p>` : ''}</div>
<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:16px 18px;display:flex;flex-direction:column;gap:7px"><span class="lbl" style="color:${LIME}">A sharper proposition</span>${ed('p', clip(clientVoice(P.valueProposition || P.territory), 220), 'style="font-size:15px;line-height:1.35;font-weight:600"')}${P.territory && P.valueProposition ? `<p style="font-size:11px;line-height:1.45;color:rgba(255,255,255,0.82)"><b style="color:#FFFFFF">The territory to own:</b> ${esc(clip(clientVoice(P.territory), 200))}</p>` : ''}</div>
</div>
${(P.messages || []).length || (P.proofPoints || []).length ? `<div class="g2c" style="gap:24px">
${(P.messages || []).length ? `<div style="display:flex;flex-direction:column;gap:0"><div class="sec"><span class="sec-t">Key messages</span></div>${P.messages.slice(0, 4).map((x, i) => `<p class="ls"><b>${i + 1}</b><span>${esc(clip(clientVoice(x), 150))}</span></p>`).join('')}</div>` : '<div></div>'}
${(P.proofPoints || []).length ? `<div style="display:flex;flex-direction:column;gap:0"><div class="sec"><span class="sec-t">The proof to lead with</span></div>${P.proofPoints.slice(0, 4).map(x => `<p class="ls"><b>+</b><span>${esc(clip(clientVoice(x), 150))}</span></p>`).join('')}</div>` : '<div></div>'}
</div>` : ''}
<div class="sec"><span class="sec-t">Twelve measures of your copy</span><span class="sec-m">Out of 10 · overall ${audit.overall} · strongest in dark</span></div>
<div class="g2 wide" style="gap:4px 28px">${[audit.scores.slice(0, 6), audit.scores.slice(6, 12)].map(col => `<div class="bars">${barRows(col.map(x => ({ label: x.label, value: x.score ?? 0, strong: (audit.strongest || []).includes(x.id) })), { max: 10, w: null })}</div>`).join('')}</div>`);

  const web2Page = !has.web2 ? '' : page(num.web2, 'Sharpening your website', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Sharpening your website and messaging</span>
<h1 class="h1">How to make your website work harder.</h1>
<p class="lede">What we recommend, most valuable first: the strategic moves that sharpen what you stand for, and the copy changes that make it land.</p></div>
${recsSorted.length ? `<div class="sec"><span class="sec-t">What we recommend</span><span class="sec-m">Strategic and copy · by impact</span></div>
<div class="g2" style="gap:14px 26px">${recsSorted.slice(0, 6).map((r, i) => `<div class="rec"><div style="display:flex;align-items:baseline;gap:10px"><span class="rec-n" style="font-size:20px">${String(i + 1).padStart(2, '0')}</span>${ed('p', clip(clientVoice(r.title), 90), 'class="rec-t" style="font-size:14px;line-height:1.25"')}</div><div style="display:flex;gap:6px"><span class="tag">${r.type === 'copy' ? 'Copy' : 'Strategic'}</span>${r.impact ? `<span class="tag" style="background:${r.impact === 'high' ? INK : '#FFFFFF'};color:${r.impact === 'high' ? '#FFFFFF' : INK};border:1px solid ${INK}">${esc(r.impact)} impact</span>` : ''}</div>${ed('p', clip(clientVoice(r.detail), 300), 'class="rec-d"')}</div>`).join('')}</div>` : ''}
${(audit?.copy || []).length ? `<div class="sec"><span class="sec-t">How it could read</span><span class="sec-m">Illustrative rewrites</span></div>
<div class="g2">${audit.copy.slice(0, 2).map(c => `<div class="rw"><span class="lbl" style="color:${SLATE}">${esc(COPY_KIND_WORDS[c.kind] || 'Rewrite')}</span>${c.original ? `<p class="rw-o"><b>Today:</b> ${esc(clip(c.original, 170))}</p>` : ''}${ed('p', clip(c.proposed, 220), 'class="rw-p"')}${c.why ? `<p class="rw-w">${esc(clip(clientVoice(c.why), 160))}</p>` : ''}</div>`).join('')}</div>` : ''}
${(audit?.gaps || []).length ? `<div style="background:${SAND};padding:14px 18px;display:flex;flex-direction:column;gap:6px"><span class="lbl" style="color:${SLATE}">What your website does not yet say</span>${audit.gaps.slice(0, 3).map(g => `<p style="font-size:11.5px;line-height:1.42">${esc(clip(clientVoice(g), 170))}</p>`).join('')}</div>` : ''}`);

  const ivShifts = input.scores?.impactVoice?.foundationShifts || null;
  const ivGrade = iv ? (iv.grade ?? gradeOf(iv.index)) : null;
  const ivBand = iv ? (iv.band ?? bandOf(iv.index)) : null;
  const ivTone = (b) => ({ great: 'on', good: 'on', issue: 'low', fail: 'low' }[b] || '');
  const ivPage = !iv ? '' : page(num.iv, 'Your impact voice', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Your impact voice</span>
<h1 class="h1">How your impact story is heard.</h1>
${ed('p', draft.ivLede || clip(clientVoice(iv.summary), 340), 'class="lede"')}</div>
<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:20px 24px;display:grid;grid-template-columns:200px 1fr;gap:24px;align-items:center">
<div style="display:flex;flex-direction:column;gap:4px"><span class="lbl" style="color:${LIME}">Impact Voice Index</span><span style="font-size:68px;font-weight:600;line-height:1;letter-spacing:-0.03em">${esc(ivGrade || '-')}</span><span style="font-size:13px;font-weight:600">${esc(bandWord(ivBand, { client: true }))}</span></div>
<div style="display:flex;flex-direction:column;gap:8px">${iv.verdict ? `<p style="font-size:20px;font-weight:600;line-height:1.2">${esc(iv.verdict.label)}</p><p style="font-size:13px;line-height:1.45;color:rgba(255,255,255,0.85)">${esc(iv.verdict.meaning)}</p>` : ''}${iv.goingQuiet ? `<p style="font-size:11.5px;color:${LIME};font-weight:600">Going quiet: impact mentions are falling while the progress behind them is real.</p>` : ''}<p style="font-size:10.5px;line-height:1.45;color:rgba(255,255,255,0.7)">How well real sustainability and impact progress becomes a story people hear and believe: eight tests from Antenna's Impact Leaders thesis. A is great, B good, C satisfactory, D an issue, E needs urgent attention.</p></div>
</div>
${ivShifts ? `<div class="sec"><span class="sec-t">How your impact story moved your foundations</span><span class="sec-m">Points, against the same scores without it</span></div>
<div class="g4">${ivShifts.map(f => `<div class="ivf ${f.delta > 0 ? 'up' : f.delta < 0 ? 'down' : ''}"><span class="lens-t">${esc(f.name)}</span><b>${esc(shiftWord(f.delta))}</b><span class="lens-d">${f.after != null ? `Now ${f.after}` : ''}</span></div>`).join('')}</div>` : ''}
<div class="sec"><span class="sec-t">The eight tests</span><span class="sec-m">By the foundation each one moves</span></div>
<div class="g2" style="gap:12px 28px">${IV_FOUNDATIONS.map(f => { const ts = iv.tests.filter(t => t.foundation === f.id); return ts.length ? `<div style="display:flex;flex-direction:column;gap:6px"><span class="lbl" style="color:${SLATE}">${esc(f.name)}</span>${ts.map(t => { const g = t.grade ?? letterOf(t.score); const b = t.band ?? bandOf(t.score); return `<div class="ivg"><span class="ivg-l ${ivTone(b)}">${esc(g || '-')}</span><span><b>${esc(t.name)}</b><i>${g ? esc(bandWord(b, { client: true })) : 'Not measured'}</i></span></div>`; }).join('')}</div>` : ''; }).join('')}</div>`);

  const ivF = iv?.framing?.counts || {};
  const ivEng = ['innovation', 'exploration', 'integrity'].reduce((t, k) => t + (ivF[k] || 0), 0);
  const ivBrake = ['obligation', 'complexity', 'compromise'].reduce((t, k) => t + (ivF[k] || 0), 0);
  const ivSeg = { advocates: 0, middle: 1, skeptics: 2 }[iv?.audience];
  const ivArch = (iv?.trend?.archive || []).filter(p => p.density != null).sort((a, b) => b.yearsAgo - a.yearsAgo);
  const check = (ok, label, note = '') => `<p class="ivc"><b class="${ok ? 'on' : ''}">${ok ? 'Yes' : 'Not yet'}</b><span>${esc(label)}${note ? `<i>${esc(clip(note, 140))}</i>` : ''}</span></p>`;
  const iv2Page = !iv ? '' : page(num.iv2, 'Making your impact heard', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Making your impact heard</span>
<h1 class="h1">Where your impact story breaks through, and where it stalls.</h1>
<p class="lede">The evidence behind the index, and the moves that would raise it.</p></div>
${ivEng + ivBrake > 0 ? `<div class="sec"><span class="sec-t">Engine, not brake</span><span class="sec-m">${iv.framing.engineShare ?? Math.round(ivEng / (ivEng + ivBrake) * 100)}% framed as innovation, exploration or integrity</span></div>
<div class="ivs"><span style="flex:${ivEng || 0.001};background:${LIME}">Innovation, exploration, integrity · ${ivEng}</span><span style="flex:${ivBrake || 0.001};background:${SAND}">Obligation, complexity, compromise · ${ivBrake}</span></div>
<div class="g2" style="gap:6px 24px">${[...(iv.quotes?.engine || []).map(q => [q, true]), ...(iv.quotes?.brake || []).map(q => [q, false])].slice(0, 4).map(([q, e]) => `<p style="font-size:11px;line-height:1.42;font-style:italic;border-left:3px solid ${e ? LIME : '#C9C4BA'};padding-left:9px;color:${e ? INK : SLATE}">“${esc(clip(q.text, 170))}”</p>`).join('')}</div>` : ''}
<div class="sec"><span class="sec-t">The missing middle</span><span class="sec-m">US audiences, Yale Program on Climate Change Communication, Fall 2025</span></div>
<div class="ivm">${[['Advocates', 25], ['The persuadable middle', 64], ['Skeptics', 11]].map(([l, n], i) => `<div style="flex:${n}" class="${ivSeg === i ? 'on' : ''}"><b>${n}%</b><span>${l}</span>${ivSeg === i ? '<i>Your impact copy is written for this group</i>' : ''}</div>`).join('')}</div>
<p style="font-size:11px;line-height:1.45;color:${SLATE}">${ivSeg == null ? `<b style="color:${INK}">Your impact copy is written for: ${esc(IV_AUDIENCE[iv.audience] || 'no clear audience')}.</b> ` : ''}Reading level ${iv.readingGrade ?? '-'} (grade 10 or below reaches the middle) · ESG jargon ${iv.jargonPer1000 ?? '-'} per 1,000 words (5 or fewer).</p>
<div class="g2c" style="gap:24px">
<div style="display:flex;flex-direction:column;gap:6px"><div class="sec"><span class="sec-t">One brand, one story</span></div>${(iv.ladder || []).length ? `<div class="ivl">${iv.ladder.map(l => `<span class="${l.proof ? 'on' : ''}">${esc({ home: 'Homepage', products: 'Products', solutions: 'Solutions', industries: 'Industries', cases: 'Case studies' }[l.area] || l.area)}</span>`).join('')}</div><p style="font-size:10.5px;color:${SLATE}">Dark: commercial pages that carry an impact proof point.</p>` : ''}${iv.commercialStory ? `<p style="font-size:11px;line-height:1.42"><b>You sell:</b> ${esc(clip(clientVoice(iv.commercialStory), 160))}</p><p style="font-size:11px;line-height:1.42"><b>Your impact story:</b> ${esc(clip(clientVoice(iv.impactStory), 160))}</p>` : ''}</div>
<div style="display:flex;flex-direction:column;gap:6px"><div class="sec"><span class="sec-t">Show your scars</span></div>${iv.scars ? `${check(iv.scars.datedTargets, 'Dated targets')}${check(iv.scars.progressReported, 'Progress reported against them')}${check(iv.scars.candour !== 'none', 'Candour about misses and hard areas', iv.scars.candourQuote ? `“${iv.scars.candourQuote}”` : '')}${(iv.verification || []).slice(0, 3).map(v => check(true, `${v.scheme} ${v.status ? `(${v.status})` : ''}`)).join('')}` : ''}${ivArch.length >= 2 ? `<p style="font-size:10.5px;line-height:1.45;color:${SLATE}"><b style="color:${INK}">Not going quiet:</b> impact mentions per 1,000 words ${ivArch.map(p => `${esc(p.label)} ${p.density}`).join(', ')}.</p>` : ''}</div>
</div>
${(iv.recommendations || []).length ? `<div class="sec"><span class="sec-t">What would raise it</span></div>
<div class="g3">${iv.recommendations.slice(0, 3).map((r, i) => `<div style="border-top:3px solid ${i === 0 ? LIME : INK};padding-top:8px;display:flex;flex-direction:column;gap:4px">${ed('p', clip(clientVoice(r.title), 80), 'style="font-size:13px;font-weight:600;line-height:1.25"')}${ed('p', clip(clientVoice(r.detail), 220), 'style="font-size:10.5px;line-height:1.42"')}</div>`).join('')}</div>` : ''}`);

  const susPage = !has.sus ? '' : page(num.sus, 'Your sustainability story', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Your sustainability story</span>
<h1 class="h1">How you tell your sustainability story.</h1>
${ed('p', draft.sustainLede || clip(clientVoice(thesis?.summary || green?.summary), 340), 'class="lede"')}</div>
${thesis?.verdict ? `<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:18px 24px;display:grid;grid-template-columns:170px 1fr;gap:20px;align-items:center"><div style="display:flex;flex-direction:column;gap:6px"><span class="lbl" style="color:${LIME}">The verdict</span><span style="font-size:22px;font-weight:600;line-height:1.1">${esc(thesis.verdict.label)}</span></div><div style="display:flex;flex-direction:column;gap:8px"><p style="font-size:13px;line-height:1.45">${esc(clientVoice(thesis.verdict.meaning))}</p><div style="display:flex;gap:8px">${[['Progress', thesis.progress], ['Voice', thesis.voice]].filter(x => x[1]).map(([k, v]) => `<span style="border:1px solid rgba(255,255,255,0.4);padding:2px 8px;font-size:10px"><b>${k}:</b> ${esc(v)}</span>`).join('')}</div></div></div>` : ''}
${thesis ? `<div class="sec"><span class="sec-t">Six principles of a story that travels</span><span class="sec-m">Breaking through · Surfacing · Buried</span></div>
<div class="g3" style="gap:12px 20px">${THESIS_TENETS.map(t => { const e = thesis.tenets?.[t.id]; return `<div class="ten"><span class="ten-t">${esc(t.name)}</span>${tenetChip(e?.level)}${e?.reason ? `<p class="ten-d">${esc(clip(clientVoice(e.reason), 170))}</p>` : ''}</div>`; }).join('')}</div>` : ''}
${green ? `<div class="sec"><span class="sec-t">Green claims to check</span><span class="sec-m">${green.counts.high} high · ${green.counts.medium} medium · ${green.counts.low} low risk</span></div>
${green.claims.slice(0, 3).map(c => `<div class="acc"><span class="tag" style="background:${c.risk === 'high' ? INK : LIME};color:${c.risk === 'high' ? '#FFFFFF' : INK}">${esc(c.risk)} risk</span><div style="display:flex;flex-direction:column;gap:3px"><p style="font-size:12.5px;font-weight:600;line-height:1.35">“${esc(clip(c.quote, 160))}”</p>${c.why ? `<p style="font-size:11px;line-height:1.4">${esc(clip(clientVoice(c.why), 170))}</p>` : ''}${c.fix ? `<p style="font-size:11px;line-height:1.4;color:${SLATE}"><b style="color:${INK}">A safer way to say it:</b> ${esc(clip(clientVoice(c.fix), 160))}</p>` : ''}</div></div>`).join('')}
<p style="font-size:10px;color:${SLATE}">Screened against the FTC Green Guides, EU rules and the UK Green Claims Code. A risk screen, not legal advice.</p>` : ''}`);

  const recs = page(num.recs, 'What to do next', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Where to focus</span>
<h1 class="h1">What to do next.</h1></div>
<div class="g2">${draft.recommendations.map((r, i) => `<div class="rec"><span class="rec-n">${String(i + 1).padStart(2, '0')}</span>${ed('p', r.title, 'class="rec-t"')}${r.attributes.length ? `<span class="tag">${esc(r.attributes.join(' · '))}</span>` : ''}${ed('p', r.text, 'class="rec-d"')}${r.firstStep ? `<p class="rec-f"><b>First step:</b> <span contenteditable="true">${esc(r.firstStep)}</span></p>` : ''}</div>`).join('')}</div>
<div class="sec"><span class="sec-t">A roadmap</span><span class="sec-m">Near, mid and longer term</span></div>
<div class="g3">${draft.roadmap.map((x, i) => `<div style="border-top:4px solid ${i === 0 ? LIME : INK};padding-top:9px;display:flex;flex-direction:column;gap:4px"><span class="lbl" style="color:${SLATE}">${esc(x.when)}</span>${ed('p', x.title, 'style="font-size:14px;font-weight:600"')}${ed('p', x.text, 'style="font-size:11px;line-height:1.42"')}</div>`).join('')}</div>
<div class="tx-sky" style="background-color:${INK};color:#FFFFFF;padding:22px 24px;display:grid;grid-template-columns:170px 1fr;gap:20px;align-items:start;margin-top:6px"><span class="lbl" style="color:${LIME};padding-top:3px">How we would start</span>${ed('p', draft.nextSteps, 'style="font-size:15px;line-height:1.45;font-weight:500"')}</div>`);

  const questions = (input.audienceIdeas || []).flatMap(x => (x.questions || []).slice(0, 1)).filter(Boolean).slice(0, 4);
  const stories = page(num.stories, 'Story ideas', `
<div class="ph"><span class="lbl" style="color:${SLATE}">Story ideas</span>
<h1 class="h1">Stories worth telling.</h1>
<p class="lede">Ideas drawn from what your audiences are asking and what we found you already do. Each is a starting point for content, media and social, not a finished campaign.</p></div>
${draft.stories.length ? `<div class="sec"><span class="sec-t">Stories your audiences are looking for</span><span class="sec-m">Format · channel</span></div>
<div class="g2">${draft.stories.map((x, i) => `<div class="rec"><div style="display:flex;align-items:baseline;gap:10px"><span class="rec-n" style="font-size:20px">${String(i + 1).padStart(2, '0')}</span>${ed('p', x.title, 'class="rec-t" style="font-size:14px;line-height:1.25"')}</div>${[x.format, x.channel].filter(Boolean).length ? `<span class="tag">${esc([x.format, x.channel].filter(Boolean).join(' · '))}</span>` : ''}${ed('p', x.text, 'class="rec-d"')}</div>`).join('')}</div>` : ''}
${questions.length ? `<div style="background:${SAND};padding:16px 20px;display:flex;flex-direction:column;gap:8px"><span class="lbl" style="color:${SLATE}">What people are asking, in their words</span><div class="g2" style="gap:8px 24px">${questions.map(q => `<p style="font-size:12.5px;line-height:1.4;font-style:italic;border-left:3px solid ${LIME};padding-left:10px">“${esc(clip(q, 140))}”</p>`).join('')}</div></div>` : ''}
<div class="tx-teal" style="background-color:#24474A;color:#FFFFFF;padding:22px 24px;display:flex;flex-direction:column;gap:14px">
<div style="display:grid;grid-template-columns:1fr 1.25fr;gap:24px;align-items:end"><div style="display:flex;flex-direction:column;gap:6px"><span class="lbl" style="color:${LIME}">HOWL by Antenna · Thought starters</span><p style="font-size:18px;line-height:1.3;font-weight:600">Most brands have more to say than the world has heard.</p></div><p style="font-size:11px;line-height:1.5;color:rgba(255,255,255,0.85)">HOWL is Antenna Group's sub-brand for bold earned creative: ideas built on what you actually do, designed to make journalists, creators and communities want to talk about you.</p></div>
${draft.starters.length ? `<p style="font-size:11px;line-height:1.4;font-style:italic;color:${LIME}">Thought starters: early ideas to explore together, not finished campaigns.</p><div style="display:grid;grid-template-columns:repeat(${draft.starters.length},minmax(0,1fr));gap:18px">${draft.starters.map(x => `<div style="border-top:3px solid ${LIME};padding-top:9px;display:flex;flex-direction:column;gap:6px">${ed('p', x.idea, 'style="font-size:12.5px;line-height:1.4;font-weight:600"')}${x.builtOn ? `<p style="font-size:10.5px;line-height:1.4;color:rgba(255,255,255,0.8)"><b style="color:#FFFFFF">Built on:</b> <span contenteditable="true">${esc(x.builtOn)}</span></p>` : ''}${x.change ? `<p style="font-size:10.5px;line-height:1.4;color:rgba(255,255,255,0.8)"><b style="color:#FFFFFF">What it changes:</b> <span contenteditable="true">${esc(x.change)}</span></p>` : ''}</div>`).join('')}</div>` : ''}
</div>`);

  const caps = page(num.caps, 'About Antenna Group', `
<div class="tx-ember" style="background-color:#2A2622;color:#FFFFFF;padding:20px 22px 16px;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;flex-direction:column;gap:2px"><span class="lbl" style="color:${LIME}">Our approach</span><span style="font-size:27px;font-weight:600;letter-spacing:-0.02em;line-height:1.1">Built around your team</span></div>
<div style="display:grid;grid-template-columns:160px 1fr;gap:14px">
<div style="display:flex;flex-direction:column"><span class="lbl" style="font-size:8.5px;color:${LIME};margin-bottom:6px">What you get</span>${WHAT_YOU_GET.map((x, i) => `<p style="font-size:10.5px;line-height:1.3;padding:6px 0;${i ? 'border-top:1px solid rgba(255,255,255,0.18)' : ''}">${esc(x)}</p>`).join('')}</div>
<div style="display:flex;flex-direction:column;gap:0"><span class="lbl" style="font-size:8.5px;color:${LIME}">This is how we get there</span>${modular()}</div>
</div>
<div style="border-left:3px solid ${LIME};background:rgba(255,255,255,0.07);padding:7px 12px;display:flex;flex-direction:column;gap:1px"><span style="font-size:13px;font-weight:600;color:${LIME}">Iterative, modular and scalable</span><span style="font-size:10px;color:rgba(255,255,255,0.85)">Every module ends in a review. We loop back when learning changes the answer.</span></div>
</div>
<div class="sec"><span class="sec-t">We can work right across the marketing mix</span><span class="sec-m">Antenna capabilities</span></div>
<p style="font-size:11px;color:${SLATE}"><b style="color:${INK}">Where we work:</b> ${SECTORS.map(esc).join(' · ')}</p>
<div class="capg">${CAPABILITIES.map(([t, d]) => `<div><b>${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}</div>`);

  const back = `<section class="pg" style="background:${LIME}">
<div style="position:absolute;left:48px;right:48px;top:40px;display:flex;justify-content:space-between;align-items:center">${LOGO(30)}<span class="lbl">antennagroup.com</span></div>
<div style="position:absolute;left:48px;right:48px;top:100px;border-top:1px solid rgba(14,22,29,0.25);padding-top:16px;display:flex;flex-direction:column;gap:6px">
<span style="font-size:20px;font-weight:600;letter-spacing:-0.01em">Thank you for reading.</span>
${assessor ? `<span style="font-size:13px"><b>${esc(assessor)}</b>, Antenna Group</span>` : ''}
<a href="mailto:${esc(contact || DEFAULT_CONTACT)}" contenteditable="true" style="font-size:12px;color:${INK};text-decoration:none">${esc(contact || DEFAULT_CONTACT)}</a>
</div>
<div style="position:absolute;left:48px;right:48px;top:236px;border-top:2px solid ${INK}"></div>
<div style="position:absolute;left:48px;top:262px;width:720px;display:flex;flex-direction:column;gap:20px">
<span class="lbl">Your Conscious Compass results</span>
<p style="font-size:88px;line-height:0.92;font-weight:600;letter-spacing:-0.045em">Let's talk about your score.</p>
${ed('p', `${input.brandName} scored ${input.overall} out of 100. Talk to us about what your results mean for your business, and what it would take to improve your score${next ? ` and move into ${next.name}` : ''}. Every finding in this report points to something we can act on together.`, 'style="font-size:17px;line-height:1.4;font-weight:300;max-width:600px"')}
</div>
<div style="position:absolute;left:48px;top:640px;display:flex;align-items:center;gap:14px"><span style="background:#FFFFFF;padding:6px;line-height:0"><a href="https://www.antennagroup.com/lets-chat" style="line-height:0"><img src="${A('qr-lets-chat.png')}" alt="QR code linking to antennagroup.com/lets-chat" style="width:86px;height:86px;image-rendering:pixelated"></a></span><span style="display:flex;flex-direction:column;gap:3px"><span style="font-size:18px;font-weight:600">Scan to book a conversation</span><a href="https://www.antennagroup.com/lets-chat" style="font-size:11.5px;color:${INK};text-decoration:none">antennagroup.com/lets-chat</a></span></div>
<img src="${A('tile-hand.jpg')}" alt="" style="position:absolute;left:304px;top:800px;width:128px;height:128px">
<span style="position:absolute;left:176px;top:928px;width:128px;height:128px;background:${INK}"></span>
<img src="${A('tile-plaza.jpg')}" alt="" style="position:absolute;left:48px;top:928px;width:128px;height:128px">
<div style="position:absolute;right:0;bottom:0;line-height:0">${MARK}</div>
</section>`;

  const font = (w, style, file) => `@font-face{font-family:'Inter';src:url('${A(file)}') format('woff2');font-weight:${w};font-style:${style};font-display:block}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${brand} · Conscious Compass report draft${version ? ` ${Number(version)}` : ''}</title>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400;1,600&display=block"><style>
${font(300, 'normal', 'inter-latin-300-normal.woff2')}${font(400, 'normal', 'inter-latin-400-normal.woff2')}${font(500, 'normal', 'inter-latin-500-normal.woff2')}${font(600, 'normal', 'inter-latin-600-normal.woff2')}${font(700, 'normal', 'inter-latin-700-normal.woff2')}${font(400, 'italic', 'inter-latin-400-italic.woff2')}
@page{size:8.5in 11in;margin:0}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
html,body{margin:0;background:#D9D7D2;font-family:'Inter',sans-serif;color:${INK};-webkit-font-smoothing:antialiased}
.pg{width:816px;height:1056px;position:relative;overflow:hidden;background:#FFFFFF;margin:24px auto;display:flex;flex-direction:column;font-size:12.5px;line-height:1.5;box-shadow:0 2px 18px rgba(0,0,0,0.12);break-after:page;page-break-after:always}
.pg *{margin:0}
.pg img{display:block;object-fit:cover}
.lbl{font-size:10px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase}
.tx-sky{background-image:url('${A('texture-sky.jpg')}');background-size:cover;background-position:center}
.tx-teal{background-image:url('${A('texture-teal.jpg')}');background-size:cover;background-position:center}
.tx-ember{background-image:url('${A('texture-ember.jpg')}');background-size:cover;background-position:center}
.hd{height:64px;flex-shrink:0;margin:0 48px;border-bottom:1px solid ${HAIR};display:flex;align-items:center;justify-content:space-between}
.hd-r{display:flex;align-items:center;gap:10px}.vr{width:1px;height:14px;background:${HAIR}}
.bd{flex:1;min-height:0;overflow:hidden;padding:20px 48px 0}.bdi{display:flex;flex-direction:column;gap:12px}
.ft{height:48px;flex-shrink:0;margin:0 48px;border-top:1px solid ${HAIR};display:flex;justify-content:space-between;align-items:center;font-size:10px;color:${SLATE}}.ft-n{font-weight:600;color:${INK}}
.ph{display:flex;flex-direction:column;gap:12px}.bars{display:flex;flex-direction:column;gap:4px}
.h1{font-size:34px;line-height:1.06;font-weight:600;letter-spacing:-0.025em}
.lede{font-size:14px;line-height:1.45;font-weight:300;max-width:720px}
.sec{display:flex;align-items:baseline;justify-content:space-between;border-top:2px solid ${INK};padding-top:10px;margin-top:4px}.sec-t{font-size:15px;font-weight:600;letter-spacing:-0.01em}.sec-m{font-size:11px;color:${SLATE}}
.g4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 18px}.g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 28px}.g2c{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px}
.fnd{border-top:4px solid ${LIME};padding-top:9px;display:flex;flex-direction:column;gap:4px}.fnd-t{font-size:15px;font-weight:600}.fnd-d{font-size:11px;line-height:1.4}
.att0{border-top:1px solid ${HAIR};padding-top:7px;display:flex;flex-direction:column;gap:2px}.att0-t{font-size:13px;font-weight:600}.att0-d{font-size:10.5px;color:${SLATE}}
.proof{background-color:${INK};color:#FFFFFF;padding:20px 24px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin-top:6px}.proof>div{display:flex;flex-direction:column;gap:4px;border-top:3px solid ${LIME};padding-top:8px}.proof-n{font-size:40px;font-weight:600;letter-spacing:-0.03em;line-height:1}.proof-l{font-size:10px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.8)}
.g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 20px}
.stg{border-top:1px solid ${HAIR};padding-top:7px;display:flex;flex-direction:column;gap:2px}.stg.on{border-top:3px solid ${LIME}}.stg-t{font-size:13px;font-weight:600}.stg-r{font-size:10px;font-weight:600;color:${SLATE}}.stg-d{font-size:11px;line-height:1.4}
.glance{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.glance>div{border-top:2px solid ${INK};padding-top:9px;display:flex;flex-direction:column;gap:3px}.gl-f{font-size:21px;font-weight:600;letter-spacing:-0.015em}.gl-f b{font-weight:600;background:${LIME};padding:0 5px}.gl-d{font-size:11px;color:${SLATE}}
.att-m{font-size:10.5px;line-height:1.4;color:${SLATE}}.att-m b{color:${INK};font-weight:600}
.lens{display:flex;flex-direction:column;gap:6px;border-top:1px solid ${HAIR};padding-top:9px}.lens-t{font-size:14px;font-weight:600}.lens-n{font-size:30px;font-weight:600;letter-spacing:-0.02em;line-height:1}.lens-d{font-size:11px;line-height:1.4;color:${SLATE}}
.pt-w{font-size:11px;line-height:1.4;font-style:italic;color:${SLATE};margin-top:3px}
.rec-f{font-size:11px;line-height:1.4;color:${SLATE}}.rec-f b{color:${INK};font-weight:600}
.mat{display:flex;gap:4px}.mat-s{display:flex;flex-direction:column;gap:2px;padding:7px 8px;font-size:9.5px;font-weight:600;line-height:1.2}.mat-s span+span{font-weight:400}
.att{display:flex;flex-direction:column;gap:4px;border-top:1px solid ${HAIR};padding-top:9px}.att-h{display:flex;justify-content:space-between;align-items:baseline}.att-t{font-size:15px;font-weight:600}.att-n{font-size:22px;font-weight:600;line-height:1}.att-s{font-size:9.5px;font-weight:600;color:${SLATE};letter-spacing:0.02em}.att-b{height:5px;background:#ECEBE7;position:relative}.att-b span{position:absolute;left:0;top:0;bottom:0;background:${INK}}.att-d{font-size:11px;line-height:1.42}
.bar{display:flex;align-items:center;gap:12px;font-size:11.5px;min-height:20px}.bar-l{width:150px;flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bar-l.b{font-weight:600}.bar-t{height:7px;background:#ECEBE7;position:relative;flex:none}.bar-t span{position:absolute;left:0;top:0;bottom:0}.bar-v{font-weight:600;width:42px}.bar-n{font-size:10px;color:${SLATE}}
.pt{display:flex;gap:12px;padding:10px 0;border-bottom:1px solid ${HAIR}}.pt-n{flex:none;width:24px;height:24px;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}.pt-t{font-size:13.5px;font-weight:600;line-height:1.25;margin-bottom:3px}.pt-d{font-size:11.5px;line-height:1.45}
.tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 22px}.tile{min-width:0;border-top:2px solid ${INK};padding-top:9px;display:flex;flex-direction:column;gap:5px}.bar-t.fx{flex:1 1 auto;min-width:40px}.tiles .bar{gap:10px}.tiles .bar-v{width:36px;flex:none}.tiles .bar-n{flex:none;width:34px}.tile-f{font-size:34px;font-weight:600;letter-spacing:-0.025em;line-height:1}.tile-l{font-size:11px;line-height:1.42;color:${SLATE}}.tile-li{font-size:11px;line-height:1.4}.tiles .bar-l{width:122px}.wide .bar-l{width:172px}.wide .bar-t.fx{flex:1 1 auto}
.rec{display:flex;flex-direction:column;gap:6px;border-top:1px solid ${HAIR};padding-top:10px}.rec-n{font-size:26px;font-weight:600;letter-spacing:-0.02em;line-height:1}.rec-t{font-size:15px;font-weight:600}.rec-d{font-size:11.5px;line-height:1.45}.tag{align-self:flex-start;background:${LIME};padding:1px 6px;font-size:8.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase}
.cap{display:flex;flex-direction:column;font-size:10.5px;line-height:1.4;margin-top:4px}.cap-r{display:grid;grid-template-columns:200px minmax(0,1fr);border-bottom:1px solid ${HAIR}}.cap-r>div{padding:7px 14px}.cap-r>div:first-child{background:${SAND}}.cap-h{border-bottom:2px solid ${INK}}.cap-h .lbl{color:${SLATE}}
.coh{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}.coh-s{display:flex;flex-direction:column;gap:2px;padding:7px 9px;border-top:3px solid ${HAIR};font-size:10px;line-height:1.2;color:${SLATE}}.coh-s span:first-child{font-size:15px;font-weight:600}.coh-s.done{border-top-color:${INK};color:${INK}}.coh-s.on{background:${LIME};border-top-color:${INK};color:${INK};font-weight:600}
.mo{position:relative;flex:none;margin-top:4px}.mo-sq{position:absolute;background:${LIME};color:${INK};display:flex;align-items:center;justify-content:center}.mo-l{position:absolute;display:flex;flex-direction:column;gap:2px}.mo-t{font-size:13px;font-weight:600;line-height:1.15}.mo-d{font-size:9.5px;line-height:1.35;color:rgba(255,255,255,0.88)}.mo-c{position:absolute;width:76px;height:76px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:13px;font-weight:600;line-height:1.15}.mo-call{position:absolute;width:250px;font-size:11px;font-style:italic;font-weight:600;line-height:1.3;color:${LIME}}
.capg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0 20px}.capg>div{display:flex;flex-direction:column;gap:2px;border-top:1px solid ${HAIR};padding:7px 0;font-size:10px;line-height:1.36}.capg b{font-size:12px;font-weight:600}
.cmp{display:grid;column-gap:14px;font-size:11px;line-height:1.35;align-items:center}.cmp>span{padding:6px 0;border-bottom:1px solid ${HAIR}}.cmp-h{font-size:9px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${SLATE};border-bottom:2px solid ${INK}!important}.cmp-n{font-weight:500}.cmp-n.b{font-weight:700}.cmp-v{display:flex;align-items:center;gap:8px}.cmp-bar{flex:1;height:6px;background:#ECEBE7;position:relative}.cmp-bar span{position:absolute;left:0;top:0;bottom:0}.cmp-v b{width:32px;font-weight:600}.cmp-p{font-size:10.5px;color:#353E48}
.aiv{display:flex;flex-direction:column;gap:5px;border-top:2px solid ${INK};padding-top:8px}.aiv-s{font-size:12.5px;font-weight:600;line-height:1.35}.aiv-q{font-size:11px;line-height:1.45;font-style:italic;border-left:3px solid ${LIME};padding-left:9px;color:#353E48}
.heat{display:grid;gap:3px;font-size:10.5px}.heat-h{font-size:9px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${SLATE};text-align:center;padding-bottom:3px}.heat-l{font-size:11px;padding:5px 0}.heat-c{display:flex;align-items:center;justify-content:center;font-weight:600;font-size:11px;min-height:24px}.heat-a{font-size:10px;color:${SLATE};display:flex;align-items:center;padding-left:6px}
.acc{display:grid;grid-template-columns:86px 1fr;gap:12px;align-items:start;border-top:1px solid ${HAIR};padding-top:9px}.acc .tag{text-align:center}
.rw{display:flex;flex-direction:column;gap:6px;border-top:2px solid ${INK};padding-top:9px}.rw-o{font-size:11px;line-height:1.42;color:${SLATE}}.rw-o b{color:${INK}}.rw-p{font-size:14px;line-height:1.35;font-weight:600;border-left:3px solid ${LIME};padding-left:10px}.rw-w{font-size:10.5px;line-height:1.4;color:${SLATE}}
.ten{display:flex;flex-direction:column;gap:5px;border-top:1px solid ${HAIR};padding-top:8px}.ten-t{font-size:13px;font-weight:600;line-height:1.25}.ten-d{font-size:10.5px;line-height:1.4}
.aic{display:grid;grid-template-columns:110px 1fr;column-gap:16px}.aic>*{border-top:1px solid ${HAIR};padding:7px 0}.aic-e{font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${SLATE}}.aic-t{font-size:12px;line-height:1.45}
.ls{display:grid;grid-template-columns:18px 1fr;gap:8px;font-size:11.5px;line-height:1.42;padding:6px 0;border-bottom:1px solid ${HAIR}}.ls b{font-weight:700}
.hm{display:grid;gap:2px;align-items:stretch}.hm-h{font-size:9px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${SLATE};text-align:center;padding-bottom:4px;align-self:end}.hm-l{font-size:11px;display:flex;align-items:center;padding-right:8px}.hm-c{display:flex;align-items:center;justify-content:center;font-weight:600;font-size:11.5px;min-height:25px;color:${INK}}.hm-ol{border-top:1px solid ${INK};margin-top:4px;font-weight:600}.hm-o{margin-top:4px;font-weight:700}.hm-a{display:flex;align-items:center;gap:7px;padding-left:8px;font-size:11px}.hm-t{flex:1;height:5px;background:#ECEBE7;position:relative}.hm-t span{position:absolute;left:0;top:0;bottom:0;background:#E83B30}.hm-a b{width:24px;font-weight:600}.hm-g{display:flex;align-items:center;justify-content:center}.hm-chip{font-size:8.5px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;padding:3px 7px}
.hm-k{display:flex;align-items:center;gap:3px;font-size:9.5px;color:${SLATE}}.hm-k i{display:inline-block;width:18px;height:9px}.hm-k span:first-child{margin-right:5px}.hm-k span:nth-child(7){margin-left:5px}
.ivt{display:grid;grid-template-columns:200px 1fr 34px 110px;gap:7px 12px;align-items:center}.ivt-n{font-size:12px;font-weight:600;display:flex;flex-direction:column}.ivt-n i{font-style:normal;font-weight:400;font-size:10px;color:${SLATE}}.ivt-b{height:7px;background:#ECEBE7;position:relative}.ivt-b span{position:absolute;left:0;top:0;bottom:0;background:${INK}}.ivt b{font-size:13px;text-align:right}.ivt-l{font-size:10.5px;color:${SLATE}}
.ivs{display:flex;font-size:10.5px;font-weight:600}.ivs span{padding:7px 9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.ivm{display:flex;gap:3px}.ivm>div{display:flex;flex-direction:column;gap:2px;padding:9px 10px;background:#ECEBE7;min-width:0}.ivm>div.on{background:${INK};color:#FFFFFF}.ivm b{font-size:18px}.ivm span{font-size:10.5px}.ivm i{font-size:9.5px;font-style:normal;color:${LIME};font-weight:600}
.ivl{display:flex;flex-wrap:wrap;gap:4px}.ivl span{padding:4px 9px;font-size:10.5px;background:#ECEBE7;color:${SLATE}}.ivl span.on{background:${INK};color:#FFFFFF}
.ivc{display:grid;grid-template-columns:58px 1fr;gap:8px;font-size:11px;line-height:1.4;border-top:1px solid ${HAIR};padding-top:5px}.ivc b{font-size:9px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${SLATE};padding-top:2px}.ivc b.on{color:${INK}}.ivc i{display:block;font-size:10px;color:${SLATE}}
.ivf{display:flex;flex-direction:column;gap:4px;border-top:4px solid ${HAIR};padding-top:10px}.ivf b{font-size:30px;font-weight:600;letter-spacing:-0.02em}.ivf.up{border-top-color:${LIME}}.ivf.down{border-top-color:${INK}}
.ivg{display:grid;grid-template-columns:34px 1fr;gap:10px;align-items:center;border-top:1px solid ${HAIR};padding-top:6px}.ivg-l{display:flex;align-items:center;justify-content:center;height:30px;font-size:15px;font-weight:700;background:#ECEBE7}.ivg-l.on{background:${LIME}}.ivg-l.low{background:${INK};color:#FFFFFF}.ivg span:last-child{display:flex;flex-direction:column;font-size:12px}.ivg i{font-style:normal;font-size:10.5px;color:${SLATE}}
[contenteditable]:hover{outline:1px dashed rgba(71,91,100,0.5);outline-offset:2px}[contenteditable]:focus{outline:2px solid ${LIME};outline-offset:2px}
.bar-top{position:sticky;top:0;z-index:5;background:${INK};color:#FFFFFF;display:flex;justify-content:space-between;align-items:center;padding:10px 20px;font-size:13px}.bar-top button{font:inherit;font-weight:600;background:${LIME};color:${INK};border:0;padding:8px 14px;cursor:pointer}
@media print{html,body{background:#FFFFFF}.pg{margin:0;box-shadow:none}.bar-top{display:none}[contenteditable]{outline:none!important}}
</style></head><body>
<div class="bar-top"><span>Report draft for ${brand}: ${plan.length + 2} pages. Click any text to edit it, then save as PDF.</span><button type="button" onclick="window.print()">Save as PDF</button></div>
${cover}${compass}${score}${attrs}${found}${has.outside ? outside : ''}${aiPage}${webPage}${web2Page}${ivPage}${iv2Page}${susPage}${recs}${stories}${caps}${back}
<script>
// Balance each page: spare space is shared between its sections, up to a
// limit, rather than left at the foot; a page that runs over (after an edit)
// is scaled down a little until it fits.
(function () {
  function balance() {
    document.querySelectorAll('.bd').forEach(function (bd) {
      var bdi = bd.firstElementChild;
      var kids = Array.prototype.slice.call(bdi.children);
      bdi.style.transform = ''; bdi.style.transformOrigin = ''; bdi.style.width = '';
      kids.forEach(function (c) { c.style.marginTop = ''; });
      var avail = bd.clientHeight - 20 - 16;
      // A heading stays with what follows it: space opens only before a
      // section, never between a heading and its content.
      var slots = kids.filter(function (c, i) { return i > 0 && !kids[i - 1].classList.contains('sec'); });
      var room = avail - bdi.scrollHeight;
      if (room > 0 && slots.length) {
        var extra = Math.min(72, room / slots.length);
        slots.forEach(function (c) { c.style.marginTop = extra + 'px'; });
      }
      var k = 1;
      // Scaled with a transform, never zoom: since Chrome standardised zoom, a
      // zoomed box widened to compensate ran off the right of the page.
      var h = bdi.scrollHeight;
      while (h * k > avail + 1 && k > 0.84) k -= 0.02;
      if (k < 1) { bdi.style.width = (100 / k) + '%'; bdi.style.transformOrigin = '0 0'; bdi.style.transform = 'scale(' + k + ')'; }
    });
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(balance); else window.addEventListener('load', balance);
  document.addEventListener('input', function () { clearTimeout(window.__bal); window.__bal = setTimeout(balance, 400); });
})();
</script>
</body></html>`;
}

// v5.9.1: the page the new tab shows while the draft is written. A moving
// ring, a running clock and a line that changes as the stages pass, so a
// minute of waiting never looks like a frozen app. The script stops itself
// once the draft (or an error) replaces the page.
export const WAIT_STEPS = [
  [0, 'Reading the full report'],
  [8, 'Weighing the scores and the evidence'],
  [20, 'Writing the summary and the attribute pages'],
  [38, 'Writing the AI, website and recommendation pages'],
  [55, 'Laying out the pages'],
  [80, 'Taking a little longer than usual. Still working'],
  [150, 'Still working. Long reports can take up to three minutes'],
];
export function draftWaitingHtml(origin = '') {
  // In the Compass app's own look: paper, Newsreader and Hanken Grotesk, the
  // 3px ink bar from the assessment rail, and the stages as a checklist.
  const F = (file) => `${origin}/fonts/${file}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Writing the report draft</title>
<style>
  @font-face{font-family:'Newsreader';src:url('${F('newsreader-400.woff2')}') format('woff2');font-weight:400}
  @font-face{font-family:'Hanken Grotesk';src:url('${F('hanken-400.woff2')}') format('woff2');font-weight:400}
  @font-face{font-family:'Hanken Grotesk';src:url('${F('hanken-600.woff2')}') format('woff2');font-weight:600}
  html,body{margin:0;height:100%;background:#FBFAF7;color:#15171A;font-family:'Hanken Grotesk',system-ui,sans-serif}
  .w{min-height:100%;display:flex;align-items:center;justify-content:center;padding:48px;box-sizing:border-box}
  .c{width:100%;max-width:520px;display:flex;flex-direction:column;gap:18px}
  .k{font-size:11.5px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:#5B6068}
  h1{font-family:'Newsreader',Georgia,serif;font-weight:400;font-size:44px;line-height:1.08;margin:0;letter-spacing:-.01em}
  .bar{height:3px;background:#E7E3DB;border-radius:2px;overflow:hidden}
  #fill{display:block;height:100%;width:0;background:#15171A;transition:width 1s linear}
  .row{display:flex;justify-content:space-between;align-items:baseline;font-size:12.5px;color:#5B6068}
  #clock{font-variant-numeric:tabular-nums}
  ol{list-style:none;margin:6px 0 0;padding:0;border-top:1px solid #DEDAD2}
  li{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid #DEDAD2;font-size:15px;color:#8A8E95}
  li i{flex:none;width:9px;height:9px;border-radius:50%;border:1.5px solid #C9C4BA;box-sizing:border-box}
  li.done{color:#2E3238}li.done i{background:#15171A;border-color:#15171A}
  li.on{color:#15171A;font-weight:600}li.on i{border-color:#15171A;animation:p 1.2s ease-in-out infinite}
  @keyframes p{50%{background:#15171A}}
  .n{font-size:12.5px;line-height:1.55;color:#5B6068}
  @media (prefers-reduced-motion:reduce){li.on i{animation:none;background:#15171A}}
</style></head><body><div class="w"><div class="c">
  <span class="k">Report draft</span>
  <h1>Writing the report draft</h1>
  <div class="bar"><span id="fill"></span></div>
  <div class="row"><span id="step" role="status" aria-live="polite">${WAIT_STEPS[0][1]}</span><span id="clock">0:00</span></div>
  <ol id="list">${WAIT_STEPS.slice(0, 5).map(([, t], i) => `<li${i === 0 ? ' class="on"' : ''}><i></i>${t}</li>`).join('')}</ol>
  <p class="n">This usually takes about a minute. Keep this tab open; the draft appears here by itself.</p>
</div></div>
<script>
  (function(){
    var steps=${JSON.stringify(WAIT_STEPS)}, t0=Date.now();
    var id=setInterval(function(){
      var step=document.getElementById('step'), fill=document.getElementById('fill'), clock=document.getElementById('clock'), list=document.getElementById('list');
      if(!step||!fill||!clock||!list){clearInterval(id);return;}
      var s=Math.floor((Date.now()-t0)/1000), cur=0;
      for(var i=0;i<steps.length;i++){if(s>=steps[i][0])cur=i;}
      step.textContent=steps[cur][1]+(cur>=5?'.':'…');
      var lis=list.children;
      for(var j=0;j<lis.length;j++){lis[j].className=j<Math.min(cur,5)?'done':(j===Math.min(cur,4)&&cur<5?'on':(cur>=5&&j===4?'on':''));}
      clock.textContent=Math.floor(s/60)+':'+('0'+(s%60)).slice(-2);
      fill.style.width=Math.min(95,100*(1-Math.exp(-s/45)))+'%';
    },1000);
  })();
</script></body></html>`;
}
