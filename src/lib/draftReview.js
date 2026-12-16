// Reviewing a report draft from a commented PDF (v5.13.0).
//
// A reviewer comments on the PDF of a report draft. The assessor uploads it,
// the comments are read and matched to the passage of the draft each one is
// about, Claude proposes a revision for each, and the assessor accepts what
// they want. The result is the next version of the draft.
//
// The rule: a revision can never change a finding or a score. It can soften,
// reframe and reword. Three kinds of change are allowed only when the
// assessor verifies them, one by one:
//   - cutting a finding (a figure in the passage goes missing),
//   - removing a block of copy that is not a finding,
//   - adding a reviewer's context (a figure the passage did not have).
// The figures check is done here, in code, not left to the model.

export const REVIEW_VERSION = 'DR-1';
export const MAX_DRAFT_VERSIONS = 6;

// ── Reading the PDF ───────────────────────────────────────────

const COMMENT_TYPES = { Highlight: 'highlight', StrikeOut: 'strike', Underline: 'underline', Squiggly: 'underline', Text: 'note', FreeText: 'note' };

const boxOfItem = (it) => {
  const [, , , , x, y] = it.transform;
  const h = it.height || Math.abs(it.transform[3]) || 8;
  return { x0: x, x1: x + (it.width || 0), y0: y, y1: y + h };
};

// The text under a highlight's quads: each text run that sits on a quad's line,
// trimmed to the part the quad covers horizontally.
export function textUnderQuads(items, quads) {
  const lines = [];
  for (let k = 0; k + 7 < quads.length; k += 8) {
    const xs = [quads[k], quads[k + 2], quads[k + 4], quads[k + 6]];
    const ys = [quads[k + 1], quads[k + 3], quads[k + 5], quads[k + 7]];
    const q = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const parts = [];
    items.forEach(it => {
      if (!it.str?.trim()) return;
      const b = boxOfItem(it);
      const mid = (b.y0 + b.y1) / 2;
      if (mid < q.y0 - 1 || mid > q.y1 + 1) return;
      const left = Math.max(b.x0, q.x0), right = Math.min(b.x1, q.x1);
      if (right <= left) return;
      const w = b.x1 - b.x0 || 1;
      const from = Math.max(0, Math.round(((left - b.x0) / w) * it.str.length));
      const to = Math.min(it.str.length, Math.round(((right - b.x0) / w) * it.str.length));
      parts.push({ x: b.x0, s: it.str.slice(from, to) });
    });
    lines.push(parts.sort((a, b) => a.x - b.x).map(p => p.s).join(''));
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim();
}

// A sticky note has no text of its own: the line it is pinned to is the anchor.
export function textNearNote(items, rect) {
  const cx = (rect[0] + rect[2]) / 2, cy = (rect[1] + rect[3]) / 2;
  let best = null;
  items.forEach(it => {
    if (!it.str?.trim()) return;
    const b = boxOfItem(it);
    const dx = cx < b.x0 ? b.x0 - cx : cx > b.x1 ? cx - b.x1 : 0;
    const dy = cy < b.y0 ? b.y0 - cy : cy > b.y1 ? cy - b.y1 : 0;
    const d = Math.hypot(dx, dy * 1.5);
    if (!best || d < best.d) best = { d, b };
  });
  if (!best) return '';
  const lineMid = (best.b.y0 + best.b.y1) / 2;
  return items.filter(it => it.str?.trim() && Math.abs((boxOfItem(it).y0 + boxOfItem(it).y1) / 2 - lineMid) < 2)
    .sort((a, b) => boxOfItem(a).x0 - boxOfItem(b).x0).map(it => it.str).join('').replace(/\s+/g, ' ').trim();
}

export function draftVersionOf(title) {
  const m = String(title || '').match(/draft\s+(\d+)\b/i);
  return m ? Number(m[1]) : null;
}

// pdfjs is passed in: the browser loads the web build, the tests the legacy one.
export async function readPdfComments(data, pdfjs) {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  let title = '';
  try { title = (await doc.getMetadata())?.info?.Title || ''; } catch { /* no metadata */ }
  const comments = [];
  const byId = {};
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const anns = (await page.getAnnotations()).filter(a => COMMENT_TYPES[a.subtype]);
    if (!anns.length) continue;
    const { items } = await page.getTextContent();
    const head = items.slice(0, 12).map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
    anns.forEach(a => {
      const text = a.contentsObj?.str?.trim() || '';
      const author = a.titleObj?.str?.trim() || '';
      // A reply joins the thread it answers.
      if (a.inReplyTo && byId[a.inReplyTo]) {
        if (text) byId[a.inReplyTo].comment += `\n${author ? `${author}: ` : ''}${text}`;
        return;
      }
      const kind = COMMENT_TYPES[a.subtype];
      const quads = a.quadPoints ? Array.from(a.quadPoints) : null;
      const anchor = quads?.length ? textUnderQuads(items, quads) : textNearNote(items, a.rect || [0, 0, 0, 0]);
      if (!text && kind !== 'strike') return;
      const c = { id: `c${comments.length + 1}`, page: n, kind, author, comment: text || 'Delete this.', anchor, pageHead: head };
      comments.push(c);
      if (a.id) byId[a.id] = c;
    });
  }
  return { title, version: draftVersionOf(title), comments };
}

// ── Finding the passage in the draft ──────────────────────────

export const norm = (s) => String(s || '').toLowerCase().replace(/[…]|\.\.\.$/g, '').replace(/[^a-z0-9]/g, '');
const tokens = (s) => new Set(String(s || '').toLowerCase().match(/[a-z0-9][a-z0-9.%']{2,}/g) || []);

// The draft's pages, each with the label its header shows ("The eight attributes").
export function draftPages(doc) {
  return Array.from(doc.querySelectorAll('section.pg')).map((el, i) => {
    const lbls = el.querySelectorAll('.hd-r .lbl');
    return { el, i, header: lbls.length > 0, label: lbls.length ? lbls[lbls.length - 1].textContent.trim() : (i === 0 ? 'Cover' : 'Back page') };
  });
}

const hasOwnText = (el) => Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());

// The page of the draft the PDF page shows: its header label appears in the
// PDF page's first words; else the same position.
function pageFor(pages, c) {
  const head = norm(c.pageHead);
  let best = null;
  pages.filter(p => p.header).forEach(p => {
    const at = head.indexOf(norm(p.label));
    if (at >= 0 && (!best || at < best.at)) best = { at, p };
  });
  return best?.p || pages[c.page - 1] || null;
}

// The smallest element whose text holds the commented text. Same version:
// an exact find. Another version: the closest passage by shared words.
export function locate(doc, c) {
  const pages = draftPages(doc);
  const page = pageFor(pages, c);
  const want = norm(c.anchor);
  const inScope = (root) => Array.from(root.querySelectorAll('*'));
  const smallestHolding = (root) => {
    let hit = null;
    inScope(root).forEach(el => {
      const t = norm(el.textContent);
      if (want.length >= 6 && t.includes(want) && (!hit || t.length <= norm(hit.textContent).length)) hit = el;
    });
    return hit;
  };
  let el = page ? smallestHolding(page.el) : null;
  let exact = !!el;
  if (!el) { el = smallestHolding(doc.body); exact = !!el; }
  let confidence = exact ? 1 : 0;
  if (!el) {
    const want2 = tokens(c.anchor);
    const pool = (page ? inScope(page.el) : inScope(doc.body)).filter(e => hasOwnText(e) && e.textContent.trim().length > 12);
    pool.forEach(e => {
      const have = tokens(e.textContent);
      const shared = [...want2].filter(t => have.has(t)).length;
      const s = want2.size ? shared / want2.size : 0;
      if (s > confidence) { confidence = s; el = e; }
    });
    if (confidence < 0.45) el = null;
  }
  if (!el) return { found: false, page: page?.label || null };
  return { found: true, exact, confidence: Math.round(confidence * 100) / 100, page: pageFor(pages, c)?.label || null, pageIndex: page?.i ?? null, el, text: el.textContent.replace(/\s+/g, ' ').trim(), scopes: scopesOf(el, page?.el) };
}

// For a removal: the passage, and up to two wider blocks around it.
export function scopesOf(el, stop) {
  const out = [{ level: 0, text: el.textContent.replace(/\s+/g, ' ').trim() }];
  let cur = el;
  while (out.length < 3 && cur.parentElement && cur.parentElement !== stop && !cur.parentElement.matches?.('.bdi, .bd, section.pg, body')) {
    cur = cur.parentElement;
    const t = cur.textContent.replace(/\s+/g, ' ').trim();
    if (t.length > out[out.length - 1].text.length * 1.2) out.push({ level: out.length, up: depthFrom(el, cur), text: t });
  }
  return out.map((s, i) => ({ ...s, up: i === 0 ? 0 : s.up }));
}
const depthFrom = (from, to) => { let n = 0, c = from; while (c && c !== to) { c = c.parentElement; n++; } return n; };

// ── The figures check ─────────────────────────────────────────

// Scores, percentages, ratios, counts, years and grades: the parts of a
// finding a revision must keep.
export function figuresIn(text) {
  const s = String(text || '');
  const nums = (s.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(n => n.replace(/,/g, ''));
  return nums;
}

const countOf = (list) => list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());

// What a proposed revision does to the figures, and whether the assessor has
// to verify it before it can be applied.
export function checkRevision(original, revised, { remove = false, kind = null } = {}) {
  const before = countOf(figuresIn(original));
  const after = countOf(figuresIn(remove ? '' : revised));
  const missing = [...before].filter(([n, c]) => (after.get(n) || 0) < c).map(([n]) => n);
  const added = [...after].filter(([n, c]) => (before.get(n) || 0) < c).map(([n]) => n);
  const reasons = [];
  const figs = (list) => list.join(', ');
  if (remove) {
    // The model's kind says whether this is a finding or other copy (a sales
    // line that repeats the score is still copy); figures say what goes with it.
    const what = kind === 'remove-copy' ? 'Removes copy' : (missing.length || kind === 'cut-finding') ? 'Removes a finding' : 'Removes copy';
    reasons.push(missing.length ? `${what}, with ${figs(missing)}` : what);
  } else {
    if (kind === 'cut-finding') reasons.push(missing.length ? `Cuts part of a finding, with ${figs(missing)}` : 'Cuts part of a finding');
    else if (missing.length) reasons.push(`Drops ${figs(missing)}`);
    if (added.length) reasons.push(`Adds ${figs(added)}`);
    if (kind === 'context' && !added.length) reasons.push('Adds the reviewer’s context');
    // A disputed finding reframed around the reviewer's account is their
    // context in the client's text, so it is verified like any other.
    if (kind === 'dispute') reasons.push('Reframes a disputed finding around the reviewer’s account');
  }
  const long = !remove && String(revised || '').length > String(original || '').length * 1.15 + 20;
  return { missing, added, verify: reasons.length > 0, reasons, long };
}

// ── The revision pass ─────────────────────────────────────────

export const REVISE_KINDS = ['wording', 'reframe', 'remove-copy', 'cut-finding', 'context', 'dispute', 'question'];

export function revisePrompt({ brand, items }) {
  return `You are revising a client-facing brand assessment report for ${brand} in response to reviewer comments made on its PDF. Each item below is one comment, the text it was attached to, and the full passage of the report that holds it.

THE RULE: a revision can never change a finding or a score. You may soften, reframe, reorder, tighten and reword. Keep every score, figure, percentage, ratio and grade the passage contains, unless the comment asks for something to be cut. Never invent facts, figures or sources.

For each item return:
- action: "rewrite" (give the new passage), "remove" (the comment asks for the passage or block to go) or "none" (no change to the text).
- kind, one of:
  "wording": a wording or tone change; the meaning stands.
  "reframe": the finding stands, presented differently (emphasis, order, framing, softer judgement).
  "remove-copy": the comment asks to remove copy that is not a finding (for example a sales line).
  "cut-finding": the comment asks to drop part of a finding.
  "context": the revision brings in the reviewer's own information (something the report did not say).
  "dispute": the comment questions whether a finding is right. Do not change the finding. If the comment gives context, reframe around it without dropping the figure, and say what needs checking.
  "question": the comment needs a reply, not a change.
- text: the full new passage for "rewrite"; empty otherwise. Write it in the report's voice: plain, specific, client-calibrated, no em dashes. Keep it no longer than the passage it replaces, so the page still fits.
- note: one line for the assessor saying what you changed and why.
- check: for "dispute", what the assessor should verify, in one line; else empty.

ITEMS:
${items.map(it => `[${it.id}] Page: ${it.page || 'unknown'}
Comment${it.author ? ` from ${it.author}` : ''}: ${it.comment}
Commented text: ${it.anchor || '(a note pinned to this passage)'}
Full passage: ${it.text}`).join('\n\n')}

Return ONLY valid JSON, no markdown: {"items":[{"id":"c1","action":"rewrite","kind":"wording","text":"","note":"","check":""}]}`;
}

export function parseRevisions(raw) {
  const m = String(raw || '').match(/\{[\s\S]*\}/);
  if (!m) return {};
  let j; try { j = JSON.parse(m[0]); } catch { return {}; }
  const out = {};
  (j.items || []).forEach(x => {
    if (!x?.id) return;
    const action = ['rewrite', 'remove', 'none'].includes(x.action) ? x.action : 'none';
    out[x.id] = { action, kind: REVISE_KINDS.includes(x.kind) ? x.kind : (action === 'remove' ? 'remove-copy' : 'wording'), text: String(x.text || '').replace(/\s*—\s*/g, ', ').trim(), note: String(x.note || '').trim(), check: String(x.check || '').trim() };
  });
  return out;
}

// One review item per comment, ready for the review screen.
export function buildReview({ comments, located, revisions }) {
  return comments.map(c => {
    const loc = located[c.id] || { found: false };
    const r = revisions[c.id] || { action: 'none', kind: 'question', text: '', note: '', check: '' };
    const remove = r.action === 'remove';
    const proposed = r.action === 'rewrite' ? r.text : '';
    const changes = loc.found && r.action !== 'none';
    const chk = changes ? checkRevision(loc.text, proposed, { remove, kind: r.kind }) : { verify: false, reasons: [], missing: [], added: [], long: false };
    return {
      id: c.id, page: loc.page || `PDF page ${c.page}`, author: c.author, comment: c.comment, anchor: c.anchor,
      found: !!loc.found, exact: !!loc.exact, confidence: loc.confidence ?? 0,
      original: loc.text || '', scopes: loc.scopes || [], pageIndex: loc.pageIndex ?? null,
      action: loc.found ? r.action : 'none', kind: r.kind, proposed, note: r.note,
      check: r.check || (r.kind === 'dispute' ? 'Check this finding against the evidence.' : ''),
      ...chk,
      // Nothing is applied until the assessor says so.
      decision: 'pending', verified: false, scope: 0,
    };
  });
}

// Whether an item may be applied as it stands.
export function canApply(item) {
  if (item.action === 'none' || !item.found) return false;
  if (item.decision !== 'accept') return false;
  return !item.verify || item.verified;
}

// The accepted items as edits to the draft. The scope widens a removal.
export function editsFrom(items, { at = new Date().toISOString() } = {}) {
  return items.filter(canApply).map(it => ({
    page: it.page, pageIndex: it.pageIndex, key: norm(it.original),
    op: it.action === 'remove' ? 'remove' : 'replace', up: it.action === 'remove' ? (it.scopes[it.scope]?.up || 0) : 0,
    text: it.action === 'remove' ? '' : it.proposed,
    kind: it.kind, verified: !!it.verify, reasons: it.reasons, comment: it.comment, author: it.author, at,
  }));
}

// Applied to the rendered draft: the passage is found by its exact text on
// its page, its words replaced (its styling kept) or the block removed.
export function applyEdits(doc, edits = []) {
  const pages = draftPages(doc);
  const applied = [], missed = [];
  edits.forEach(e => {
    const page = pages.find(p => p.i === e.pageIndex && p.label === e.page) || pages.find(p => p.label === e.page);
    const roots = page ? [page.el] : [doc.body];
    const matches = [];
    roots.forEach(r => r.querySelectorAll('*').forEach(x => { if (norm(x.textContent) === e.key) matches.push(x); }));
    // The deepest match: the passage itself, not a wrapper with the same words.
    const el = matches.find(m => !matches.some(o => o !== m && m.contains(o))) || null;
    if (!el) { missed.push(e); return; }
    if (e.op === 'remove') {
      let target = el;
      for (let i = 0; i < (e.up || 0) && target.parentElement; i++) target = target.parentElement;
      target.remove();
    } else {
      el.textContent = e.text;
    }
    applied.push(e);
  });
  return { applied, missed };
}

// What changed in this version, for the assessor (never the client).
export function changeLog(edits) {
  return edits.map(e => ({ page: e.page, kind: e.kind, op: e.op, verified: e.verified, reasons: e.reasons, comment: e.comment, author: e.author }));
}
