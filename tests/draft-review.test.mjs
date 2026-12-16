// v5.13.0: reviewing a report draft from a commented PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as dr from '../src/lib/draftReview.js';
import { draftHtml, normalizeDraft } from '../src/lib/reportDraft.js';
import { ATTRIBUTES } from '../src/data/rubric.js';

const input = { brandName: 'Acme', overall: 52, scores: Object.fromEntries(ATTRIBUTES.map((a, i) => [a.id, { score: 41 + i * 3 }])) };
const render = () => new JSDOM(draftHtml({ input, draft: normalizeDraft(JSON.stringify({ summary: 'Acme scores 52 out of 100. The operating companies carry real credibility. The parent brand is not yet connecting that portfolio into a story that reaches customers.' }), input), version: 3 })).window.document;
const pageHead = (doc, label) => `ACME ${label.toUpperCase()} more words`;

test('figures: a revision keeps every figure, or the assessor verifies it', () => {
  const orig = 'The ratio is 8.8 announcement pieces to every independent article. YouTube averages 44 views per upload.';
  assert.equal(dr.checkRevision(orig, 'Coverage runs 8.8 announcement pieces to each independent article, and YouTube averages 44 views.').verify, false);
  const cut = dr.checkRevision(orig, 'Coverage is mostly announcements.');
  assert.equal(cut.verify, true);
  assert.deepEqual(cut.missing.sort(), ['44', '8.8']);
  const ctx = dr.checkRevision(orig, 'The ratio is 8.8 announcement pieces to every independent article, though Vontier itself issued 3 releases. YouTube averages 44 views per upload.');
  assert.deepEqual(ctx.added, ['3']);
  assert.ok(ctx.reasons.some(r => /Adds 3/.test(r)));
  assert.equal(dr.checkRevision(orig, '', { remove: true }).reasons[0], 'Removes a finding, with 8.8, 44');
  assert.equal(dr.checkRevision('Acme scored 52. Talk to us.', '', { remove: true, kind: 'remove-copy' }).reasons[0], 'Removes copy, with 52');
  assert.equal(dr.checkRevision(orig, orig, { kind: 'dispute' }).verify, true, 'a reframed dispute is verified');
  assert.match(dr.checkRevision('Site is fast. A 2024 date.', 'Site is fast.', { kind: 'cut-finding' }).reasons[0], /^Cuts part of a finding, with 2024/);
  assert.equal(dr.checkRevision('Talk to us about your results.', '', { remove: true }).reasons[0], 'Removes copy');
  assert.equal(dr.checkRevision('A sales line.', 'A sales line, softer.', { kind: 'context' }).verify, true);
});

test('the draft prints its version in the title, and the PDF title gives it back', () => {
  const doc = render();
  assert.match(doc.title, /draft 3\b/);
  assert.equal(dr.draftVersionOf(doc.title), 3);
  assert.equal(dr.draftVersionOf('Vontier · Conscious Compass report draft'), null);
});

test('a highlight finds its passage, a note finds its paragraph, and edits apply', () => {
  const doc = render();
  const pages = dr.draftPages(doc);
  assert.equal(pages[0].label, 'Cover');
  assert.equal(pages[pages.length - 1].label, 'Back page');
  const score = pages.find(p => /score/i.test(p.label));
  const c1 = { id: 'c1', page: score.i + 1, kind: 'highlight', comment: 'Into a cohesive story.', anchor: 'a story that reaches customers.', pageHead: pageHead(doc, score.label) };
  const l1 = dr.locate(doc, c1);
  assert.ok(l1.found && l1.exact, 'exact find');
  assert.match(l1.text, /^Acme scores 52/);
  const back = pages[pages.length - 1];
  const para = Array.from(back.el.querySelectorAll('p')).find(p => /Talk to us/.test(p.textContent));
  const c2 = { id: 'c2', page: pages.length, kind: 'note', comment: 'Can we remove all of this?', anchor: para.textContent.slice(0, 50), pageHead: 'ANTENNAGROUP.COM Thank you for reading' };
  const l2 = dr.locate(doc, c2);
  assert.ok(l2.found);
  assert.ok(l2.scopes.length >= 1);
  // Another version of the text: the closest passage by shared words.
  const l3 = dr.locate(doc, { ...c1, anchor: 'The parent brand is not yet joining the portfolio into a story reaching customers' });
  assert.ok(l3.found && !l3.exact && l3.confidence >= 0.45);

  const revisions = { c1: { action: 'rewrite', kind: 'wording', text: 'Acme scores 52 out of 100. The operating companies carry real credibility. The parent brand is not yet connecting that portfolio into a cohesive story that reaches customers.', note: '', check: '' },
    c2: { action: 'remove', kind: 'remove-copy', text: '', note: '', check: '' } };
  const items = dr.buildReview({ comments: [c1, c2], located: { c1: l1, c2: l2 }, revisions });
  assert.equal(items[0].verify, false);
  assert.equal(items[1].verify, true, 'removing copy needs verification');
  // Nothing applies until accepted; a verify item needs the tick too.
  assert.equal(dr.editsFrom(items).length, 0);
  items[0].decision = 'accept'; items[1].decision = 'accept';
  assert.equal(dr.editsFrom(items).length, 1);
  items[1].verified = true;
  const edits = dr.editsFrom(items);
  assert.equal(edits.length, 2);
  const doc2 = render();
  const out = dr.applyEdits(doc2, edits);
  assert.equal(out.missed.length, 0);
  assert.ok(doc2.body.textContent.includes('a cohesive story that reaches'));
  assert.ok(!doc2.body.textContent.includes('Talk to us about'));
  assert.ok(doc2.body.textContent.includes('Scan to book a conversation'), 'only the paragraph went');
  assert.equal(dr.changeLog(edits)[1].verified, true);
});

test('the revision pass: prompt carries the rule, parsing is strict', () => {
  const p = dr.revisePrompt({ brand: 'Acme', items: [{ id: 'c1', page: 'Your score', comment: 'Into a cohesive story.', anchor: 'a story', text: 'Full passage', author: 'K' }] });
  assert.match(p, /can never change a finding or a score/);
  assert.match(p, /Comment from K: Into a cohesive story/);
  const r = dr.parseRevisions('x {"items":[{"id":"c1","action":"rewrite","kind":"reframe","text":"A — B","note":"n"},{"id":"c2","action":"bogus","kind":"bogus"}]} y');
  assert.equal(r.c1.text, 'A, B', 'no em dashes');
  assert.equal(r.c2.action, 'none');
  assert.equal(r.c2.kind, 'wording');
  assert.deepEqual(dr.parseRevisions('nothing'), {});
});
