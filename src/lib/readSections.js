// The further sections of a read (v5.7.1), described once and drawn twice:
// as pages of the teaser's long-form PDF (teaserReport.js) and as sections
// of the full assessment's Word document (App.jsx). Each section is a title,
// an eyebrow and a list of items; an item is plain data with a kind:
//   subhead  { kicker, figure?, suffix?, lede? }
//   figures  { cells: [{ n, label, tone }] }
//   row      { mark, tone, title?, quote?, body?, meta? }
//   bar      { label, pct, value, strong?, note? }
//   para     { text, style: lead | body | muted | quote }
//   pull     { text, caption }
//   verdict  { v: { label, meaning }, progress, voice }
//   spacer   { n }
// Tones are good (green), mid (amber), strong (ink, filled) and plain.

import { CV_SOURCES, STABILITY_WORDS, PROOF_STATUS_WORDS, CHALLENGE_WORDS, proofCounts } from './outsideIn.js';
import { TREND_WORDS, FIT_WORDS, PURPOSE_PAID_WORDS } from './marketSignals.js';
import { STATUS_WORDS as CHANNEL_STATUS_WORDS, PURPOSE_WORDS } from './channels.js';
import { FOUNDATIONS, gradeOf, bandOf, letterOf, bandWord, shiftWord } from './impactVoice.js';

const lensTone = (n) => (n > 0 ? 'mid' : 'good');
const levelTone = (id) => (id === 'breaking' ? 'good' : id === 'surfacing' ? 'mid' : id === 'buried' ? 'strong' : 'plain');
const sevTone = { high: 'strong', medium: 'mid', low: 'good' };
const statusTone = { pass: 'good', warn: 'mid', fail: 'strong', active: 'good', discussed: 'good', quiet: 'mid', dormant: 'strong', absent: 'plain', unknown: 'plain', unheard: 'plain' };
const READY_WORDS = { pass: 'Pass', warn: 'Check', fail: 'Fail' };
const CRAWL_WORDS = { allowed: 'allowed', blocked: 'blocked', limited: 'partly blocked', unknown: 'not confirmed' };
const ACC_KIND = { wrong: 'Wrong', outdated: 'Out of date', confused: 'Mix-up' };
const ACC_SEV = { high: 'matter to buyers', medium: 'worth fixing', low: 'minor' };
const ENGINE = { claude: 'Claude', chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity', copilot: 'Copilot', grok: 'Grok' };
const listOf = (xs) => (xs.length <= 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const fmtK = (n) => (n == null ? '' : n >= 10000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(n));

export function readSections(data, { xLine = null } = {}) {
  const out = [];

  // What the four lenses rest on, and the reputation flags.
  if (data.lensEvidence || data.negativeTriggers?.length) {
    const items = [];
    if (data.lensEvidence) {
      items.push(({ k: 'subhead',  kicker: 'What the four lenses rest on', lede: 'The issues the read observed under each lens, and where a lens was scored down for what could not be verified rather than for anything found.' }));
      (data.pillars || []).forEach(p => {
        const e = data.lensEvidence[p.id] || {};
        const notes = [e.gaps > 0 ? `${e.gaps} gap${e.gaps === 1 ? '' : 's'} in the public record` : null, e.lowOnAbsenceAlone ? 'Scored down for what could not be verified, not for anything found' : null].filter(Boolean).join(' · ');
        items.push(({ k: 'row',  mark: e.issues > 0 ? `${e.issues} issue${e.issues === 1 ? '' : 's'}` : 'No issues', tone: lensTone(e.issues), title: `${p.name}${p.score != null ? `  ${p.score}` : ''}`, body: e.issues > 0 && e.worst ? `Worst: ${e.worst}.` : '', meta: notes }));
      });
    }
    if (data.negativeTriggers?.length) {
      items.push({ k: 'spacer', n: 10 }, ({ k: 'subhead',  kicker: 'Weighing against the brand', lede: 'What the read observed that counts against it, with the lens each bears on.' }));
      data.negativeTriggers.forEach(t => items.push(({ k: 'row',  mark: 'Against', tone: 'strong', title: t.text, meta: [t.lens ? `${t.lens[0].toUpperCase()}${t.lens.slice(1)}` : '', t.source].filter(Boolean).join(' · ') })));
    }
    out.push({ title: 'Behind the four lenses', eyebrow: data.lensHeading || 'Trust lenses', items });
  }

  // The Impact Voice Index (v5.11.0), in place of the sustainability
  // narrative when it has run.
  const iv = data.impactVoice;
  if (iv?.tests) {
    const grade = iv.grade ?? gradeOf(iv.index);
    const band = iv.band ?? bandOf(iv.index);
    const tone = (b) => ({ great: 'good', good: 'good', satisfactory: 'mid', issue: 'strong', fail: 'strong' }[b] || 'plain');
    const items = [{ k: 'subhead', kicker: 'Impact Voice Index', figure: grade || '-', suffix: bandWord(band, { client: true }), lede: iv.summary || 'How well the brand turns real sustainability and impact progress into a story people hear and believe.' }];
    if (iv.verdict) items.push({ k: 'verdict', v: iv.verdict, progress: iv.progress, voice: iv.voice });
    if (iv.goingQuiet) items.push({ k: 'para', text: 'Going quiet: impact mentions are falling while the progress behind them is real.', style: 'body' });
    if (iv.foundationShifts?.length) {
      items.push({ k: 'subhead', kicker: 'How the impact story moved the four foundations', lede: 'Each foundation worked out with and without the index, which moves each attribute by up to 5 points.' });
      items.push({ k: 'figures', cells: iv.foundationShifts.map(f => ({ n: shiftWord(f.delta), label: f.name, tone: f.delta > 0 ? 'good' : f.delta < 0 ? 'strong' : 'plain' })) });
    }
    FOUNDATIONS.forEach(f => {
      const ts = (iv.tests || []).filter(t => t.foundation === f.id);
      if (!ts.length) return;
      items.push({ k: 'subhead', kicker: f.name });
      ts.forEach(t => { const g = t.grade ?? letterOf(t.score); const b = t.band ?? bandOf(t.score); items.push({ k: 'row', mark: g || '-', tone: tone(b), title: t.name, body: t.measures.filter(x => !x.na).map(x => `${x.label}${x.value ? `: ${x.value}` : ''}`).join(' · '), meta: g ? bandWord(b, { client: true }) : 'Not measured' }); });
    });
    if (iv.quotes?.brake?.length || iv.quotes?.engine?.length) {
      items.push({ k: 'subhead', kicker: 'Engine, not brake', lede: iv.framing?.engineShare != null ? `${iv.framing.engineShare}% of impact statements are framed as innovation, exploration or integrity.` : '' });
      (iv.quotes.engine || []).forEach(q => items.push({ k: 'para', text: `“${q.text}”`, style: 'quote' }));
      (iv.quotes.brake || []).forEach(q => items.push({ k: 'para', text: `“${q.text}”`, style: 'muted' }));
    }
    if (iv.gaps?.length) { items.push({ k: 'subhead', kicker: 'The biggest gaps' }); iv.gaps.forEach(g => items.push({ k: 'row', mark: 'Gap', tone: 'mid', title: g })); }
    if (iv.recommendations?.length) { items.push({ k: 'subhead', kicker: 'What to do' }); iv.recommendations.forEach(r => items.push({ k: 'row', mark: 'Do', tone: 'good', title: r.title, body: r.detail })); }
    out.push({ title: 'Impact Voice Index', eyebrow: 'How the impact story is heard', items });
  }

  // The sustainability narrative.
  if (data.thesis && !iv?.tests) {
    const t = data.thesis;
    const items = [{ k: 'para', text: t.summary, style: 'lead' }];
    if (t.verdict) items.push({ k: 'verdict', v: t.verdict, progress: t.progress, voice: t.voice });
    if (t.present === false) items.push({ k: 'para', text: 'No sustainability narrative is observable for this brand.', style: 'muted' });
    else if (t.tenets?.length) {
      // Unrated counts as buried, as on the web read.
      const n = (id) => t.tenets.filter(x => (x.levelId || 'buried') === id).length;
      items.push(({ k: 'subhead',  kicker: 'Six principles', lede: `${n('breaking')} breaking through, ${n('surfacing')} surfacing, ${n('buried')} buried.` }));
      t.tenets.forEach(x => items.push(({ k: 'row',  mark: x.level, tone: levelTone(x.levelId), title: x.name, body: x.reason })));
    }
    out.push({ title: 'Sustainability narrative', eyebrow: 'How the brand tells its sustainability story', items });
  }

  // The view from outside.
  const o = data.outsideIn;
  if (o) {
    const items = [];
    if (o.category?.share) {
      const cv = o.category;
      const used = CV_SOURCES.filter(s => cv.bySource?.[s.id]?.answered > 0).map(s => s.label);
      items.push(({ k: 'subhead',  kicker: 'Category visibility', figure: `${cv.share.brand?.pct ?? 0}%`, lede: `How often the brand is named when people ask ${cv.rows?.length || cv.questions?.length || 0} questions about its market without naming any company${used.length ? `, across ${listOf(used)}` : ''}.` }));
      const ents = [...cv.entities].sort((a, b) => (cv.share[b.id]?.pct || 0) - (cv.share[a.id]?.pct || 0));
      const max = Math.max(1, ...ents.map(e => cv.share[e.id]?.pct || 0));
      ents.forEach(e => items.push(({ k: 'bar',  label: e.name, pct: ((cv.share[e.id]?.pct || 0) / max) * 100, value: `${cv.share[e.id]?.pct || 0}%`, strong: e.id === 'brand' })));
      items.push({ k: 'spacer', n: 18 });
    }
    if (o.aiAccuracy) {
      const a = o.aiAccuracy;
      const n = a.errors.length;
      items.push(({ k: 'subhead',  kicker: 'AI accuracy', lede: `${n ? `${n} thing${n === 1 ? '' : 's'} the AI engines get wrong or out of date about the brand, checked against its own website.` : 'The AI engines describe the brand the way its own website does: no errors found.'} Answers from ${listOf(a.checked.map(k => ENGINE[k] || k))} were checked.` }));
      if (n) items.push({ k: 'figures', cells: ['high', 'medium', 'low'].map(x => ({ n: a.counts[x], label: ACC_SEV[x], tone: x === 'medium' ? 'mid' : x === 'low' ? 'plain' : 'strong' })) });
      a.errors.forEach(e => items.push(({ k: 'row',  mark: ACC_KIND[e.kind] || 'Wrong', tone: sevTone[e.severity], title: `${listOf(e.engines.map(k => ENGINE[k] || k))}: ${e.claim}`, quote: e.engineQuote, body: e.siteQuote ? `The website: “${e.siteQuote}”` : '', meta: e.fix ? `Fix: ${e.fix}` : '' })));
      if (a.omissions?.length) items.push(({ k: 'row',  mark: 'Left out', tone: 'plain', title: 'What every engine leaves out', body: a.omissions.map(x => x.fact).join(' ') }));
      if (a.summary) items.push({ k: 'para', text: a.summary, style: 'muted' });
    }
    if (o.timeline) {
      const t = o.timeline;
      items.push(({ k: 'subhead',  kicker: 'Purpose over three years', figure: STABILITY_WORDS[t.stability] || 'Unclear', lede: t.summary }));
      t.points.forEach(p => items.push(({ k: 'row',  mark: `${p.label}${p.date ? ` · ${p.date.slice(0, 4)}` : ''}`, tone: p.found ? 'plain' : 'plain', title: p.found ? p.purpose : 'No archived copy', meta: (p.themes || []).join(' · ') })));
    }
    if (o.readiness) {
      const r = o.readiness;
      const search = r.crawlers.filter(c => c.use === 'search');
      items.push(({ k: 'subhead',  kicker: 'AI readiness', figure: r.score, suffix: '/100', lede: `Whether the site lets AI engines read it and tells them clearly who the brand is.${search.length ? ` AI search crawlers: ${search.map(c => `${c.engine} ${CRAWL_WORDS[c.status] || c.status}`).join(', ')}.` : ''}` }));
      r.items.forEach(i => items.push(({ k: 'row',  mark: READY_WORDS[i.status] || i.status, tone: statusTone[i.status], title: i.label, body: i.detail })));
    }
    if (o.shareOfSearch?.brands?.length) {
      const t = o.shareOfSearch; const b0 = t.brands[0];
      items.push(({ k: 'subhead',  kicker: 'Share of search', figure: t.measurable ? `${b0.share}%` : '-', lede: t.measurable ? `${b0.term}'s share of Google search interest against ${t.brands.length > 1 ? `${t.brands.length - 1} competitor${t.brands.length > 2 ? 's' : ''}` : 'no competitors'}, ${t.geo || 'worldwide'}, over the last twelve months.` : 'Search interest in every name was too low for Google Trends to measure, which is itself a sign of low awareness.' }));
      t.brands.forEach((b, i) => items.push(({ k: 'bar',  label: b.term, pct: b.share, value: `${b.share}%`, strong: i === 0, note: TREND_WORDS[b.direction] || '' })));
      const rel = t.related || {};
      [['brand', 'Searched with'], ['category', 'Searched around']].forEach(([k, lead]) => {
        const r = rel[k];
        if (!r) return;
        const rising = r.rising.map(x => `${x.query} (${x.growth})`);
        const top = r.top.filter(x => !r.rising.some(y => y.query === x.query)).map(x => x.query);
        items.push(({ k: 'row',  mark: k === 'brand' ? 'With the brand' : 'The category', title: `${lead} “${r.term}”`, body: rising.length ? `Rising: ${rising.join(', ')}.` : '', meta: top.length ? `Top: ${top.join(', ')}.` : (!rising.length ? 'Too little search for Google Trends to list related searches.' : '') }));
      });
      items.push({ k: 'spacer', n: 12 });
    }
    if (o.proof) {
      const p = o.proof; const c = proofCounts(p);
      const regs = (p.registries || []).filter(r => r.status !== 'not_relevant');
      items.push(({ k: 'subhead', kicker: 'Third-party proof', lede: p.verdict || 'What independent registries, certifications and challenges say about the brand\'s claims.' }));
      items.push({ k: 'figures', cells: [{ n: c.proven, label: 'independently verified', tone: 'good' }, { n: c.committed, label: 'committed, not yet validated', tone: 'mid' }, { n: c.challenges, label: `challenge${c.challenges === 1 ? '' : 's'} found`, tone: 'strong' }] });
      regs.forEach(r => items.push(({ k: 'row', mark: PROOF_STATUS_WORDS[r.status] || r.status, tone: r.status === 'verified' ? 'good' : r.status === 'committed' ? 'mid' : r.status === 'lapsed' ? 'strong' : 'plain', title: r.registry, body: r.detail || '' })));
      (p.certifications || []).forEach(x => items.push(({ k: 'row', mark: 'Certified', tone: 'good', title: x.name, body: x.detail || '' })));
      (p.challenges || []).forEach(x => items.push(({ k: 'row', mark: CHALLENGE_WORDS[x.type] || 'Challenge', tone: 'strong', title: x.summary, meta: x.date || '' })));
      items.push({ k: 'spacer', n: 10 });
    }
    if (o.paid) {
      const g = o.paid.google; const so = o.paid.social;
      items.push(({ k: 'subhead', kicker: 'Paid media', figure: g ? g.total : '-', lede: `${g ? (g.total ? `Google ads in the library: ${g.active} shown in the last two weeks; ${g.formats.text} text, ${g.formats.image} image and ${g.formats.video} video${g.first ? `, running since ${g.first}` : ''}.` : "No ads in Google's ads library for the brand's website.") : 'Google ads not read.'}${so ? ` ${FIT_WORDS[so.messageFit] || ''}. ${PURPOSE_PAID_WORDS[so.purposeInPaid] || ''}.` : ''}` }));
      (so?.platforms || []).forEach(x => items.push(({ k: 'row', mark: { active: 'Running', recent: 'Recent', none: 'None found', unknown: 'Not confirmed' }[x.status] || x.status, tone: x.status === 'active' ? 'good' : x.status === 'recent' ? 'mid' : 'plain', title: x.platform, body: x.adsSeen ? `${x.adsSeen} ads seen.` : '', meta: x.messages?.length ? x.messages.map(m => `\u201C${m}\u201D`).join(' \u00B7 ') : '' })));
      if (g?.messages?.length) items.push(({ k: 'row', mark: 'Google text ads', tone: 'plain', title: 'Recent messages', body: g.messages.map(m => `\u201C${m}\u201D`).join(' ') }));
      if (so?.fitNote) items.push({ k: 'para', text: so.fitNote, style: 'muted' });
    }
    if (o.greenClaims) {
      const g = o.greenClaims;
      items.push(({ k: 'subhead',  kicker: 'Green claims risk', lede: g.claims.length ? 'Environmental claims on the website, screened against the FTC Green Guides, the EU rules in force since September 2026 and the UK Green Claims Code. A risk screen, not legal advice.' : 'No environmental claims were found on the pages read.' }));
      if (g.claims.length) items.push({ k: 'figures', cells: ['high', 'medium', 'low'].map(x => ({ n: g.counts[x], label: `${x} risk`, tone: x === 'medium' ? 'mid' : x === 'low' ? 'good' : 'strong' })) });
      g.claims.forEach(c => items.push(({ k: 'row',  mark: `${c.risk} risk`, tone: sevTone[c.risk], quote: c.quote, body: c.why, meta: c.fix ? `Fix: ${c.fix}` : '' })));
      if (g.summary) items.push({ k: 'para', text: g.summary, style: 'muted' });
    }
    if (items.length) out.push({ title: 'The view from outside', eyebrow: 'How the brand shows up beyond its own channels', items });
  }

  // Channels, then what ChatGPT and X say.
  const ch = data.channels;
  if (ch || data.chatgptView || (data.xPulse && xLine)) {
    const items = [];
    if (ch?.rows?.length) {
      const live = ch.rows.filter(r => r.status === 'active' || r.status === 'discussed').length;
      items.push(({ k: 'subhead',  kicker: 'Other channels', figure: live, suffix: `/${ch.rows.length}`, lede: 'Where the brand shows up beyond LinkedIn, X, Instagram and YouTube, and where people talk about it. Active: posted within a month. Quiet: within four months. Dormant: longer ago.' }));
      ch.rows.forEach(r => items.push(({ k: 'row',  mark: CHANNEL_STATUS_WORDS[r.status] || r.status, tone: statusTone[r.status], title: r.label, body: [r.figure != null ? `${fmtK(r.figure)} ${r.figureLabel || ''}`.trim() : '', r.last ? `Last ${r.last}` : '', r.note ? `${r.note[0].toUpperCase()}${r.note.slice(1)}` : ''].filter(Boolean).join('. '), meta: r.source || '' })));
    }
    if (ch?.leaders?.length) {
      items.push({ k: 'spacer', n: 10 }, ({ k: 'subhead',  kicker: "Leaders' own voices", lede: 'Whether the people who lead the brand carry its purpose in their own channels, not only its products.' }));
      ch.leaders.forEach(l => items.push(({ k: 'row',  mark: PURPOSE_WORDS[l.purposeTalk] || 'Not confirmed', tone: l.purposeTalk === 'often' ? 'good' : l.purposeTalk === 'sometimes' ? 'mid' : 'plain', title: `${l.name}${l.role ? `, ${l.role}` : ''}`, body: `Talks about the purpose: ${(PURPOSE_WORDS[l.purposeTalk] || 'not confirmed').toLowerCase()}.${l.read ? ` ${l.read}` : ''}`, meta: (l.platforms || []).map(p => [p.platform, p.followers, p.cadence].filter(Boolean).join(' ')).join(' · ') })));
    }
    if (ch?.reviews?.length) {
      items.push({ k: 'spacer', n: 10 }, ({ k: 'subhead',  kicker: 'Review ratings', lede: 'Out of 5, on the review sites that matter for this category.' }));
      ch.reviews.forEach(r => items.push(({ k: 'bar',  label: r.site, pct: (r.rating / 5) * 100, value: r.rating.toFixed(1), strong: true, note: r.count != null ? `${r.count.toLocaleString('en-US')} reviews` : '' })));
      items.push({ k: 'spacer', n: 12 });
    }
    if (data.chatgptView) {
      const v = data.chatgptView;
      items.push(({ k: 'subhead',  kicker: 'What ChatGPT tells buyers' }));
      items.push(({ k: 'pull', text: v.excerpt, caption: `Asked the way a prospective customer would ask it, through the OpenAI API with web search${v.askedAt ? ` on ${new Date(v.askedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}` : ''}${v.sources ? `, citing ${v.sources} source${v.sources === 1 ? '' : 's'}` : ''}. The ChatGPT app can answer a little differently.` }));
    }
    if (data.xPulse && xLine) {
      items.push(({ k: 'subhead',  kicker: 'On X, last 90 days' }));
      items.push({ k: 'para', text: xLine ? xLine(data.xPulse) : '', style: 'body' });
    }
    out.push({ title: 'Beyond the main channels', eyebrow: 'Other channels, ChatGPT and X', items });
  }

  // How earned creative could help, then HOWL.
  if (data.eco) {
    const e = data.eco;
    const items = [{ k: 'para', text: e.opening, style: 'lead' }];
    (e.opportunities || []).forEach(x => items.push(({ k: 'row',  mark: `Lifts ${x.name}`, tone: 'plain', title: Number.isFinite(Number(x.score)) ? `Now ${x.score}` : '', body: x.change })));
    if (e.howl) {
      items.push({ k: 'spacer', n: 8 }, ({ k: 'subhead',  kicker: 'HOWL by Antenna' }));
      items.push({ k: 'para', text: e.howl.opener, style: 'quote' });
      items.push({ k: 'para', text: e.howl.body, style: 'body' });
    }
    out.push({ title: 'How earned creative could help', eyebrow: 'Earned creative', items });
  }
  return out;
}


// The same items as Word paragraphs, for the full assessment's document. The
// docx classes and the document's palette are passed in, so this module does
// not load docx itself.
export function readSectionItemsDocx(items, { Paragraph, TextRun, BorderStyle }, { SANS, SERIF, INK, MUTED, POS, LINE_SPACING, clean = (x) => x }) {
  const TONE_HEX = { good: POS, mid: '9A6A12', strong: INK, plain: MUTED };
  return items.flatMap(it => {
    const t = (text, o = {}) => new TextRun({ text: clean(String(text ?? '')), size: 20, font: SANS, ...o });
    const p = (children, o = {}) => new Paragraph({ spacing: { after: 60, ...LINE_SPACING }, children, ...o });
    switch (it.k) {
      case 'subhead': return [
        new Paragraph({ spacing: { before: 280, after: 60 }, border: { top: { style: BorderStyle.SINGLE, size: 6, color: INK, space: 8 } }, children: [t(String(it.kicker).toUpperCase(), { bold: true, size: 16, color: MUTED, characterSpacing: 30 })] }),
        ...(it.figure != null ? [p([t(it.figure, { font: SERIF, size: 44, color: INK }), ...(it.suffix ? [t(` ${it.suffix}`, { size: 20, color: MUTED })] : [])])] : []),
        ...(it.lede ? [p([t(it.lede)], { spacing: { after: 120, ...LINE_SPACING } })] : []),
      ];
      case 'figures': return [p(it.cells.flatMap((c, i) => [t(`${i ? '     ' : ''}${c.n} `, { font: SERIF, size: 32, color: TONE_HEX[c.tone] || INK }), t(c.label, { size: 17, color: MUTED })]), { spacing: { after: 120 } })];
      case 'row': return [
        p([t(`${String(it.mark).toUpperCase()}   `, { bold: true, size: 16, color: TONE_HEX[it.tone] || MUTED, characterSpacing: 20 }), ...(it.title ? [t(it.title, { bold: true, color: INK })] : [])], { spacing: { before: 100, after: 30, ...LINE_SPACING } }),
        ...(it.quote ? [p([t(`\u201C${it.quote}\u201D`, { font: SERIF, italics: true, size: 21, color: INK })], { spacing: { after: 30, ...LINE_SPACING } })] : []),
        ...(it.body ? [p([t(it.body, { color: '2E3238' })], { spacing: { after: 30, ...LINE_SPACING } })] : []),
        ...(it.meta ? [p([t(it.meta, { size: 17, color: MUTED })], { spacing: { after: 40, ...LINE_SPACING } })] : []),
      ];
      case 'bar': return [p([t(it.label, { bold: !!it.strong, color: INK }), t(`   ${it.value}`, { bold: true, color: INK }), ...(it.note ? [t(`   ${it.note}`, { size: 17, color: MUTED })] : [])], { spacing: { after: 30 } })];
      case 'para': return it.text ? [p([t(it.text, it.style === 'lead' ? { font: SERIF, size: 26, color: INK } : it.style === 'quote' ? { font: SERIF, italics: true, size: 24, color: INK } : it.style === 'muted' ? { size: 18, color: MUTED } : {})], { spacing: { before: 60, after: 120, ...LINE_SPACING } })] : [];
      case 'pull': return [
        p([t(it.text, { font: SERIF, italics: true, size: 24, color: INK })], { border: { left: { style: BorderStyle.SINGLE, size: 12, color: INK, space: 10 } }, indent: { left: 240 }, spacing: { after: 40, ...LINE_SPACING } }),
        ...(it.caption ? [p([t(it.caption, { size: 17, color: MUTED })], { indent: { left: 240 }, spacing: { after: 120 } })] : []),
      ];
      default: return [];
    }
      
  });
}
