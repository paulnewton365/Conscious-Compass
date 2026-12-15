// The website copy audit as a Word document (v5.9.0): the narrative report,
// in the brief's output structure: executive summary, scorecard, the twelve
// dimensions in detail, page by page, gaps, recommendations, positioning and
// narrative, illustrative copy, commercial effectiveness, competitors, what
// others say (kept separate), conclusion, and the pages and sources read.
// docx is passed in, so this module does not load it.

import { DIMENSIONS, COPY_KIND_WORDS, scoreWord } from './copyAudit.js';

const SANS = 'Hanken Grotesk', SERIF = 'Newsreader';
const INK = '15171A', MUTED = '5B6068', POS = '2F6B55', AMBER = '9A6A12', RULE = 'DEDAD2', SAND = 'EFEDE9';
const clean = (t) => String(t ?? '').replace(/[—–]/g, ', ');

export function copyAuditDocument(docx, a, { brand, url, date = new Date() } = {}) {
  const { Document, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType } = docx;
  const t = (text, o = {}) => new TextRun({ text: clean(text), font: SANS, size: 20, color: INK, ...o });
  const p = (children, o = {}) => new Paragraph({ spacing: { after: 100, line: 276, lineRule: 'auto' }, children: Array.isArray(children) ? children : [t(children)], ...o });
  const h1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360, after: 120 }, children: [new TextRun({ text: clean(text), font: SERIF, size: 36, color: INK })] });
  const h2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 80 }, children: [new TextRun({ text: clean(text), font: SANS, size: 24, bold: true, color: INK })] });
  const bullet = (children) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60, line: 276, lineRule: 'auto' }, children: Array.isArray(children) ? children : [t(children)] });
  const label = (text) => t(`${String(text).toUpperCase()}  `, { bold: true, size: 15, color: MUTED, characterSpacing: 20 });
  const quote = (text) => new Paragraph({ indent: { left: 240 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: INK, space: 8 } }, spacing: { after: 60, line: 276, lineRule: 'auto' }, children: [new TextRun({ text: `“${clean(text)}”`, font: SERIF, italics: true, size: 21, color: INK })] });
  const hair = { style: BorderStyle.SINGLE, size: 4, color: RULE };
  const cell = (children, w, fill = null) => new TableCell({ width: { size: w, type: WidthType.DXA }, margins: { top: 80, bottom: 80, left: 100, right: 100 }, borders: { top: hair, bottom: hair, left: hair, right: hair }, ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill } } : {}), children: Array.isArray(children) ? children : [p(children, { spacing: { after: 0 } })] });
  const tone = (v) => (v === 'strong' || v === 'yes' ? POS : v === 'weak' || v === 'no' ? INK : AMBER);
  const byId = Object.fromEntries(a.scores.map(s => [s.id, s]));
  const day = new Date(a.auditedAt || date).toLocaleDateString('en-US', { dateStyle: 'long' });

  const children = [
    new Paragraph({ spacing: { after: 60 }, children: [label('Corporate Brand and Communications Audit'), t(a.version, { size: 15, color: MUTED })] }),
    new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: clean(brand), font: SERIF, size: 56, color: INK })] }),
    p([t(`${url} · ${day} · ${a.pagesRead} pages reviewed · audited by ChatGPT${a.model ? ` (${a.model})` : ''}`, { color: MUTED, size: 18 })]),

    h1('1. Executive summary'),
    p([t(`${a.overall}`, { font: SERIF, size: 48 }), t(' / 10 overall', { color: MUTED })]),
    p(a.summary),
    p([label('Central proposition'), t(a.centralProposition, { bold: true })]),
    p(a.propositionVerdict),
    p([label('Strongest'), t(a.strongest.map(id => byId[id]?.label).filter(Boolean).join(', '))]),
    p([label('Weakest'), t(a.weakest.map(id => byId[id]?.label).filter(Boolean).join(', '))]),

    h1('2. Scorecard'),
    new Table({ width: { size: 9360, type: WidthType.DXA }, columnWidths: [4200, 900, 4260], rows: [
      new TableRow({ tableHeader: true, children: [cell([p([label('Dimension')], { spacing: { after: 0 } })], 4200, SAND), cell([p([label('Score')], { spacing: { after: 0 } })], 900, SAND), cell([p([label('Reading')], { spacing: { after: 0 } })], 4260, SAND)] }),
      ...a.scores.map(s => new TableRow({ children: [cell([p([t(s.label, { bold: true })], { spacing: { after: 0 } })], 4200), cell([p([t(String(s.score ?? '-'), { font: SERIF, size: 26 })], { spacing: { after: 0 } })], 900), cell([p([t(scoreWord(s.score), { color: MUTED })], { spacing: { after: 0 } })], 4260)] })),
    ] }),
    p([t('1 to 2 very weak, 3 to 4 below average, 5 to 6 competent, 7 to 8 strong, 9 to 10 exceptional.', { size: 17, color: MUTED })], { spacing: { before: 80, after: 100 } }),

    h1('3. The twelve dimensions'),
    ...DIMENSIONS.flatMap(d => {
      const s = byId[d.id];
      if (!s) return [];
      return [h2(`${s.label}: ${s.score ?? '-'} / 10`), p(s.rationale), ...s.evidence.flatMap(e => [quote(e.quote), p([t(e.url, { size: 16, color: MUTED })])])];
    }),
    ...(a.personality.current ? [h2('Brand personality'), p([label('Projected today'), t(a.personality.current)]), p([label('Worth expressing'), t(a.personality.recommended)])] : []),
    ...(a.audiences.length ? [h2('Audiences'), ...a.audiences.flatMap(x => [p([t(`${x.audience}: `, { bold: true }), t(x.answered === 'yes' ? 'answered' : x.answered === 'partly' ? 'partly answered' : 'not answered', { color: tone(x.answered), bold: true })]), p(`Needs: ${x.needs}`), ...(x.missing ? [p(`Missing: ${x.missing}`)] : [])])] : []),

    h1('4. Page by page'),
    ...a.pages.flatMap(pg => [p([t(pg.area ? `${pg.area}  ` : '', { bold: true }), t(pg.url, { color: MUTED, size: 18 })], { spacing: { after: 30 } }), p(pg.verdict)]),
    ...(a.discovery?.missing?.length ? [p([label('Not found on the site'), t(a.discovery.missing.join(', '))])] : []),

    h1('5. Messaging gaps and missed opportunities'),
    ...a.gaps.map(g => bullet(g)),

    h1('6. Strategic recommendations'),
    ...a.recommendations.flatMap((r, i) => [p([t(`${i + 1}. ${r.title}`, { bold: true }), t(`   ${r.type === 'copy' ? 'Copy improvement' : 'Strategic messaging'} · ${r.impact} impact`, { color: MUTED, size: 17 })], { spacing: { before: 120, after: 40 } }), p(r.detail)]),

    h1('7. Positioning and narrative'),
    p([label('Territory'), t(a.positioning.territory)]),
    p([label('Value proposition'), t(a.positioning.valueProposition)]),
    p([label('Purpose'), t(a.positioning.purpose)]),
    p([label('Narrative'), t(a.positioning.narrative)]),
    ...(a.positioning.messages.length ? [h2('Supporting messages'), ...a.positioning.messages.map(m => bullet(m))] : []),
    ...(a.positioning.proofPoints.length ? [h2('Proof points'), ...a.positioning.proofPoints.map(m => bullet(m))] : []),
    ...(a.positioning.themes.length ? [h2('Themes to own'), ...a.positioning.themes.map(m => bullet(m))] : []),

    h1('8. Illustrative copy improvements'),
    ...a.copy.flatMap(c => [h2(COPY_KIND_WORDS[c.kind] || 'Rewrite'), ...(c.original ? [p([label('Today'), t(c.original, { color: MUTED })])] : []), p([label('Proposed'), t(c.proposed, { bold: true })]), p([label('Why'), t(c.why)])]),

    h1('9. Commercial effectiveness'),
    ...a.commercial.flatMap(c => [p([t(`${c.question}  `, { bold: true }), t(c.verdict.toUpperCase(), { bold: true, size: 16, color: tone(c.verdict) })], { spacing: { after: 30 } }), p(c.note)]),

    h1('10. Competitive positioning'),
    ...a.competitors.flatMap(c => [p([t(c.name, { bold: true }), ...(c.url ? [t(`  ${c.url}`, { size: 16, color: MUTED })] : [])], { spacing: { after: 30 } }), p(c.positioning), p([label('Contrast'), t(c.contrast)])]),

    h1('11. What others say'),
    p([t('From web search, kept separate from the website assessment above: what the wider world says about the company, not what it says about itself.', { color: MUTED, size: 18 })]),
    p(a.external.summary),
    ...(a.external.linkedin ? [p([label('LinkedIn'), t(a.external.linkedin)])] : []),
    ...(a.external.media ? [p([label('Media'), t(a.external.media)])] : []),
    ...(a.external.recognition ? [p([label('Recognition'), t(a.external.recognition)])] : []),
    ...a.external.sources.map(x => bullet([t(`${x.title}: `), t(x.url, { color: MUTED, size: 17 })])),

    h1('12. Conclusion'),
    p(a.conclusion),
    ...(a.limitations.length ? [h2('Limitations'), ...a.limitations.map(x => bullet(x))] : []),
    h2('Pages reviewed'),
    ...(a.discovery?.urls || []).map(u => bullet([t(`${u.area}: `, { bold: true }), t(u.url, { size: 18 })])),
  ];
  return new Document({
    creator: 'Antenna Group', title: `${brand}: Corporate Brand and Communications Audit`,
    styles: { default: { document: { run: { font: SANS, size: 20, color: INK } } } },
    sections: [{ properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1300, bottom: 1300, left: 1440, right: 1440 } } }, children }],
  });
}
