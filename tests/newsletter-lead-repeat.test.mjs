// v5.2.1: a story that led one of the last four issues does not lead again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickLead, sameStory } from '../api/refresh-stay-conscious-newsletter.js';

const story = (headline, url, extra = {}) => ({ headline, category: 'AI & Search', insight: 'One. Two.', whyItMatters: 'Because.', sources: [{ url }], ...extra });

test('same story: a shared source page, or a headline that shares most of its words', () => {
  assert.ok(sameStory(story('A', 'https://www.ft.com/content/abc?x=1'), story('B', 'http://ft.com/content/abc/')));
  assert.ok(sameStory(story('Google expands AI Mode ads to every advertiser', 'https://a.com/1'), story('Google AI Mode ads open to every advertiser worldwide', 'https://b.com/2')));
  assert.ok(!sameStory(story('Google expands AI Mode ads', 'https://a.com/1'), story('Meta tests brand safety controls for Threads', 'https://b.com/2')));
});

test('the top-ranked story is skipped when it led last week, even with nothing else to choose by topic', () => {
  const last = story('EU green claims directive delayed again', 'https://news.eu/claims');
  const items = [story('EU delays the green claims directive again', 'https://other.com/x', { category: 'Regulation' }), story('Brands pull back from purpose ads', 'https://c.com/y', { category: 'Purpose' })];
  assert.equal(pickLead(items, [], [last]).headline, 'Brands pull back from purpose ads');
  assert.equal(pickLead(items, [], []).headline, items[0].headline, 'no history: the order stands');
  assert.equal(pickLead([items[0]], [], [last]).headline, items[0].headline, 'only repeats left: one still leads, and the run flags it');
});

test('the run reads the last four leads and flags a forced repeat for review', () => {
  const src = readFileSync(new URL('../api/refresh-stay-conscious-newsletter.js', import.meta.url), 'utf8');
  assert.match(src, /newsletter->leadStory&order=refreshed_at\.desc&limit=3/);
  assert.match(src, /pickLead\(intelligenceItems, recentLeads, recentLeadItems\)/);
  assert.match(readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8'), /data-field="lead-repeat"/);
});
