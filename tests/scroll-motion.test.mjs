// v5.6.1: report sections reveal by their top edge, whatever their height. A
// view from outside taller than about six screens never reached the old 15%
// threshold, so it stayed invisible and the report looked blank below it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { startScrollMotion, REVEAL_OPTIONS } from '../src/lib/scrollMotion.js';

test('reveal options: any part of the section past the bottom margin counts', () => {
  assert.equal(REVEAL_OPTIONS.threshold, 0);
  assert.match(REVEAL_OPTIONS.rootMargin, /^0px 0px -\d+% 0px$/);
});

test('a section far taller than the screen is revealed as soon as it comes in', () => {
  const dom = new JSDOM('<!doctype html><div id="r"><section id="tall"></section></div>', { pretendToBeVisual: true });
  const win = dom.window;
  let cb = null; let opts = null; const watched = [];
  win.IntersectionObserver = class { constructor(f, o) { cb = f; opts = o; } observe(el) { watched.push(el); } unobserve() {} disconnect() {} };
  win.matchMedia = () => ({ matches: false });
  const root = win.document.getElementById('r');
  const tall = win.document.getElementById('tall');
  // Below the fold at the start.
  tall.getBoundingClientRect = () => ({ top: 5000, bottom: 15000, height: 10000 });
  startScrollMotion(root, win);
  assert.deepEqual(opts, REVEAL_OPTIONS);
  assert.ok(watched.includes(tall) && !tall.classList.contains('is-revealed'));
  // 900px of a 10,000px section on screen: a ratio of 0.09.
  cb([{ target: tall, isIntersecting: true, intersectionRatio: 0.09 }]);
  assert.ok(tall.classList.contains('is-revealed'));
});
