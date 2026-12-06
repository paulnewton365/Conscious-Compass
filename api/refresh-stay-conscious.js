// Vercel Cron Job — runs every Sunday at 22:00 UTC
// Calls Claude with web search, saves results to Supabase stay_conscious_cache table
// Schedule defined in vercel.json: "0 22 * * 0"

import { requireUser } from './_auth.js';
import { headlineOverlap } from '../src/lib/newsletter.js';
import { searchedResults, normUrl, factCheckStories } from './refresh-stay-conscious-newsletter.js';
// ── The weekly brief (v4.8.0) ─────────────────────────────────
// Until 4.8.0 the stories were written for brand assessors, in six fixed
// categories led by AI Visibility, and the lead was chosen from AI first, so
// AI led almost every issue. The brief now covers conscious marketing as a
// whole, for the people Antenna Group and HOWL work with, weighted to the
// sectors Antenna serves; stories come back ranked by significance, and the
// newsletter picks a lead whose topic has not led recently.
export const STORY_CATEGORIES = [
  'AI & Search', 'Media Relations', 'Thought Leadership', 'Paid Media', 'Social & Influencer', 'Integrated Marketing',
  'Creativity', 'Trust & Reputation', 'Measurement & Attribution', 'Purpose & Sustainability', 'B2B & B2C', 'Agency & Industry',
];
// v4.13.2: Earned Creative is no longer a story topic, because every issue
// has its own earned creative section; Thought Leadership takes its place,
// and Media Relations covers earned media of every kind.
export const PRIORITY_SECTORS = ['climate tech', 'placemaking and real estate', 'OEMs and manufacturers', 'data centers', 'consumer brands that want to be on the right side of history and grow commercially'];

export const STAY_CONSCIOUS_PROMPT = `You are the editor of Stay Conscious, Antenna Group's weekly briefing on conscious marketing. Antenna Group is an integrated marketing and communications agency for climate, energy, real estate, health and B2B technology brands; HOWL is its earned creative studio. Readers are Antenna Group staff, and the people they advise: CMOs, chief sustainability officers, CEOs, communications leaders and marketing professionals.

Conscious marketing is marketing that earns attention, trust and growth by being credible, purposeful and well made: brands that want to be on the right side of history and grow commercially as well.

Find exactly 6 stories from the last two weeks that these readers should know about: the main announcements, research, rulings, platform changes, campaigns, deals and trends that change how brands build reputation, influence and growth. Be specific and current. No generic marketing advice. Write with conviction.

What counts as a story (v4.20.4). Each item must be a story, not an observation:
- Something specific happened: a named organization, person or body did something, or published something, on a date in the last two weeks. A trend, a general statistic or "brands are increasingly..." is not a story unless a specific new report, ruling, launch or campaign is the news, and you name it.
- It has a point for conscious marketing. Restating the announcement is not enough: say what it changes for how a brand earns trust, proves its purpose or sustainability claims, spends its media, or communicates responsibly. If you cannot find that point, choose another story.
- It is sourced: the page you cite reports the event itself, not a round-up that mentions it in passing.

Topics to draw from, each story in a different one:
${STORY_CATEGORIES.map(c => `- ${c}`).join('\n')}
(AI & Search, v4.26.2: look first for news about what AI assistants and AI search prioritise when people use them to look up a brand: which sources ChatGPT, Gemini, Claude, Perplexity, Copilot, Grok and Google's AI Overviews and AI Mode cite or favour for a brand's reputation, credibility, relevance, trust and benefits (news coverage, reviews, Wikipedia, Reddit and forums, owned content, research, structured data), platform announcements about sourcing and citations, and named studies of what these engines cite. Say what it means for how a brand earns its place in those answers. Media Relations covers earned media of every kind: press coverage, journalists and newsrooms, PR, and how coverage is won and measured. Thought Leadership covers executive visibility, bylines, original research, speaking and points of view that build a brand's authority. Trust & Reputation covers authenticity, credibility and influence. Purpose & Sustainability covers purpose marketing, sustainability claims and climate communications. Agency & Industry covers developments in the agency and PR world that matter to Antenna Group and HOWL's clients.)
Earned creative campaigns have their own section in the newsletter, so no story should be about an earned creative stunt or activation.

Rules for the spread:
- Six different topics. At most one story about AI.
- Include one AI & Search story about how AI engines source and present brands (see above) whenever a sourced one exists from the last two weeks; if there is none that recent, one from the last month will do. If there is none at all, use another topic and do not stretch a weaker AI story to fit.
- At least three of the six should be grounded in these sectors: ${PRIORITY_SECTORS.join('; ')}. Name the sector in the story.
- Mix business-to-business and consumer stories, and say which a story is about when it matters.
- List the stories in order of significance to these readers, most significant first. Significance means how much it changes what a CMO, CSO, CEO or communications leader should do, not how much it is being talked about.

Return ONLY valid JSON, no preamble, no explanation, no markdown fences:
{"items":[{"headline":"...","category":"...","insight":"...","whyItMatters":"...","sources":[{"title":"...","outlet":"...","url":"https://..."}]}]}

Each item:
- headline: punchy, specific, max 12 words
- category: exactly one of: ${STORY_CATEGORIES.join(' | ')}
- insight: 2-3 sentences. What happened, who did it and when, with specifics and figures where possible.
- whyItMatters: 1-2 sentences. The point for conscious marketing: what it means for a brand that wants to be trusted and to grow, and what a CMO, sustainability or communications leader should do or watch. Never a restatement of the news.
- sources: one or two pages your searches returned that support the specific facts and figures in this item: the page title, the publication, and its url. Use only pages you actually found; never invent or reconstruct a link. Every figure in the insight must come from one of these pages. If you cannot source an item, replace it with one you can.

US English. No em dashes or en dashes.`;

// ── Sources (v4.7.0) ──────────────────────────────────────────
// Staff repeat these stories to clients, so each must carry the pages behind
// it. A source counts only if the web search itself returned that page, the
// same rule as earned creative: the model cannot invent a link.
// v4.10.0: a story with no source is always dropped, and every story left is
// fact-checked against its pages (factCheckStories).
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export function attachSources(items = [], content = []) {
  const found = searchedResults(content);
  return items.map(it => {
    const seen = new Set();
    const sources = (Array.isArray(it?.sources) ? it.sources : [])
      .map(x => ({ url: String(x?.url || '').trim(), title: String(x?.title || '').replace(/\s+/g, ' ').trim().slice(0, 200), outlet: String(x?.outlet || '').trim().slice(0, 80) }))
      .filter(x => x.url.startsWith('https://') && found.has(normUrl(x.url)))
      .filter(x => { const k = normUrl(x.url); if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 2)
      .map(x => ({ ...x, title: x.title || String(found.get(normUrl(x.url)) || '').slice(0, 200), outlet: x.outlet || host(x.url) }));
    return { ...it, sources };
  });
}
export function keepSourced(items = []) {
  const sourced = items.filter(i => i.sources?.length);
  return { items: sourced, dropped: items.length - sourced.length };
}
// The wider net (v4.10.0): six stories is the aim; a second, wider search
// runs when fewer pass the fact check, if it can start within two minutes
// twenty of the job's five.
export const WIDER_TARGET = 6;
// Backup stories (v4.14.0): searched every week, at the same time as the
// first six are checked, so a story that fails its check is replaced without
// waiting. They may go back up to three months for a well-sourced story.
export const BACKUP_COUNT = 6;
// The floor (v4.23.0): an issue needs at least three stories, a lead and two
// more. When fewer pass after the first six and the backups, one more search
// runs at once, for openly readable sources, if it can start within three
// minutes of the job's five.
export const STORY_FLOOR = 3;
export const RESCUE_START_BY_MS = 180000;
export function widerPrompt(history, { need, kept = [], tried = [] }) {
  const used = new Set(kept.map(i => i.category));
  const open = STORY_CATEGORIES.filter(c => !used.has(c));
  return `${STAY_CONSCIOUS_PROMPT}${history}

BACKUP STORIES. Some of this week's stories may not be confirmed by their sources, so write exactly ${need} more item(s) as backups, with these changes to the rules above:
- Look across the last month first. If there are not enough strong stories, go back up to three months; a well-sourced story from earlier in the quarter beats a thin one from this week.
- Each item in a different topic. Prefer topics this week's stories have not used: ${open.join(', ')}. If you run short, any topic will do.
- Any sector will do; the sector rule is relaxed for these.
- Choose stories you can source well: every fact and figure in the insight must be on the page you cite. Prefer sources whose pages are openly readable (press releases, research reports, company newsrooms, open news sites) over paywalled ones.
Do not repeat any of these stories: ${tried.map(it => `"${it.headline}"`).join('; ')}.`;
}
// Tops up the stories that passed with backups that passed: first one per
// topic not yet used, then any, up to the six an issue needs.
export function fillStories(passed = [], backups = [], target = WIDER_TARGET) {
  const out = [...passed].slice(0, target);
  const used = new Set(out.map(i => i.category));
  backups.forEach(b => { if (out.length < target && !used.has(b.category)) { out.push(b); used.add(b.category); } });
  backups.forEach(b => { if (out.length < target && !out.includes(b)) out.push(b); });
  return out;
}

// The fact-check report is kept in row 2 of the cache, beside the stories in
// row 1, with the same timestamp so the newsletter can tell it belongs to them.
export const STORY_ROW = 1;
export const REPORT_ROW = 2;

// ── No repeats (v4.5.0) ───────────────────────────────────────
// Each week's stories are written knowing what earlier issues covered: the
// live issue and recent archived editions. A story may come back only if it
// has moved on or there is a new angle on it, and then it says so: it names
// the earlier story (followUp.ref) and what is new, and the issue links to the
// earlier edition. A story that looks like an earlier one but is not marked
// as a follow-up is replaced, or dropped, in code; the rule does not rely on
// the model remembering it.
// headlineOverlap lives in src/lib/newsletter.js (v4.7.0), shared with the newsletter job.
export { headlineOverlap };
export const REPEAT_THRESHOLD = 0.6;
const firstSentence = (t, n = 160) => { const v = String(t || '').replace(/\s+/g, ' ').trim(); const m = v.match(/^.+?[.!?](\s|$)/); return (m ? m[0] : v).trim().slice(0, n); };

// Past stories, newest edition first, one entry per headline. Each edition is
// identified by when it was published, which is how the archive keys it.
export function pastStories(editions = [], max = 60) {
  const out = []; const seen = new Set();
  editions.forEach(ed => {
    const stories = [ed?.lead, ...(Array.isArray(ed?.items) ? ed.items : [])].filter(x => x && x.headline);
    stories.forEach(st => {
      const k = String(st.headline).toLowerCase().trim();
      if (seen.has(k) || out.length >= max) return;
      seen.add(k);
      out.push({ ref: `P${out.length + 1}`, issueNumber: Number(ed.issueNumber) || null, editionAt: ed.editionAt || null,
        headline: String(st.headline).slice(0, 200), category: String(st.category || ''), gist: firstSentence(st.insight) });
    });
  });
  return out;
}

export function historyPromptBlock(past = []) {
  if (!past.length) return '';
  return `

ALREADY COVERED in recent issues (ref, issue, headline, gist):
${past.map(p => `- ${p.ref} | Issue ${p.issueNumber ?? '?'} | ${p.headline} | ${p.gist}`).join('\n')}

Do not repeat any of these. Each item must be a story readers have not had from us. You may return to one of them only if it has materially moved on (new data, a new development, a ruling or launch, a reversal) or you have a genuinely new perspective on it. When you do, add to that item "followUp":{"ref":"P3","whatsNew":"One sentence on what has changed or the new angle."}, and open its insight by acknowledging the earlier coverage in plain words (for example "Two weeks ago we reported X. Since then, Y."). Never present a past story as new.`;
}

// Keeps a followUp only when it names a real past story; finds items that
// repeat a past story without saying so.
export function checkAgainstHistory(items = [], past = []) {
  const byRef = new Map(past.map(p => [p.ref, p]));
  const checked = items.map(it => {
    const ref = String(it?.followUp?.ref || '').trim();
    const p = byRef.get(ref);
    const out = { ...it };
    delete out.followUp;
    if (p) out.followUp = { issueNumber: p.issueNumber, editionAt: p.editionAt, headline: p.headline, whatsNew: String(it.followUp.whatsNew || '').trim().slice(0, 300) };
    return out;
  });
  const repeats = checked
    .map((it, i) => ({ i, match: it.followUp ? null : past.find(p => headlineOverlap(it.headline, p.headline) >= REPEAT_THRESHOLD) }))
    .filter(r => r.match);
  return { items: checked, repeats };
}

const parseItems = (data) => {
  const text = (data.content?.filter(b => b.type === 'text').map(b => b.text).join('\n') || '').trim();
  const clean = text.replace(/```json[\s\S]*?```/g, m => m.slice(7, -3)).replace(/```/g, '').trim();
  const jsonMatch = clean.match(/\{[\s\S]*"items"[\s\S]*\}/);
  const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : clean);
  return Array.isArray(parsed?.items) ? parsed.items : [];
};

// Reads the live issue and the last six months of archived editions. Either
// may be missing (no issue yet, archive table not created): then less history.
// When an admin revises the current issue (v4.14.2), its own stories are not
// "earlier coverage": they may come back if they still pass.
async function loadEditions(supabaseUrl, supabaseKey, fetchImpl = fetch, { includeLive = true } = {}) {
  const headers = { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` };
  const get = async (url) => { try { const r = await fetchImpl(url, { headers }); return r.ok ? await r.json() : []; } catch { return []; } };
  const [live, archived] = await Promise.all([
    get(`${supabaseUrl}/rest/v1/stay_conscious_newsletter?select=refreshed_at,issue_number:newsletter->issueNumber,lead:newsletter->leadStory,items:newsletter->intelligenceItems&id=eq.1&limit=1`),   // the live issue, never a draft (v4.7.0)
    get(`${supabaseUrl}/rest/v1/stay_conscious_newsletter_archive?select=refreshed_at,issue_number,lead:newsletter->leadStory,items:newsletter->intelligenceItems&order=refreshed_at.desc&limit=26`),
  ]);
  return [...(includeLive ? (live || []) : []), ...(archived || [])]
    .filter(r => r && r.refreshed_at)
    .filter((r, i, all) => all.findIndex(x => x.refreshed_at === r.refreshed_at) === i)
    .map(r => ({ issueNumber: r.issue_number, editionAt: r.refreshed_at, lead: r.lead, items: r.items }));
}

export default async function handler(req, res) {
  // Callers must be signed in (v3.100.1); see api/_auth.js.
  if (!(await requireUser(req, res, { admin: true, allowCron: true }))) return;   // admins or the scheduled run only (v3.124.2)
  // Vercel cron jobs call with GET; also allow POST for manual triggering
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!anthropicKey || !supabaseUrl || !supabaseKey) {
    return res.status(500).json({ error: 'Missing environment variables: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY' });
  }

  try {
    const ask = async (prompt) => {
      const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': anthropicKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 4000,
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 9 }],   // six topics, sourced (v4.8.0)
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!claudeRes.ok) {
        const err = await claudeRes.json().catch(() => ({}));
        throw new Error(err.error?.message || `Claude API error ${claudeRes.status}`);
      }
      const data = await claudeRes.json();
      // Sources are checked against this call's own search results (v4.7.0).
      searchedResults(data.content || []).forEach((v, k) => found.set(k, [found.get(k), v].filter(Boolean).join(' ')));
      return attachSources(parseItems(data), data.content || []);
    };
    // Everything the searches returned, for the fact check when a page cannot be opened (v4.10.0).
    const found = new Map();
    const started = Date.now();

    // What earlier issues covered (v4.5.0).
    const revising = String(req.query?.revise || req.body?.revise || '') === '1';
    const past = pastStories(await loadEditions(supabaseUrl, supabaseKey, fetch, { includeLive: !revising }));
    const history = historyPromptBlock(past);
    let { items, repeats } = checkAgainstHistory(await ask(STAY_CONSCIOUS_PROMPT + history), past);
    if (!items.length) throw new Error('No items in Claude response');
    // Every story is checked against its pages (v4.10.0); one with no source
    // is dropped by the check. The job has five minutes; the check starts no
    // new work after four and a half. The check reads pages the server cannot
    // open through Claude (v4.14.0), so it needs the key.
    const checkOpts = { anthropicKey, found, deadline: started + 270000 };
    // Backups are searched and checked now, while this week's six are (v4.14.0).
    const firstSix = items;
    const backupsReady = ask(widerPrompt(history, { need: BACKUP_COUNT, kept: firstSix, tried: firstSix }))
      .catch(() => [])
      .then(more => {
        const fresh = checkAgainstHistory(more, past);
        return fresh.items.filter((_, i) => !fresh.repeats.some(r => r.i === i)).filter(it => !firstSix.some(x => headlineOverlap(it.headline, x.headline) >= REPEAT_THRESHOLD));
      })
      .then(usable => factCheckStories(usable, checkOpts))
      .catch(() => ({ items: [], reports: [] }));

    // Stories that repeat an earlier one without saying so are replaced once,
    // in the same categories; any still repeating are left out.
    let replaced = 0;
    if (repeats.length) {
      const swap = await ask(`${STAY_CONSCIOUS_PROMPT}${history}

Write exactly ${repeats.length} replacement item(s), for these categories: ${repeats.map(r => items[r.i].category).join(', ')}. These were rejected because they repeat earlier coverage: ${repeats.map(r => `"${items[r.i].headline}" (same as ${r.match.ref})`).join('; ')}. Also avoid this week's other stories: ${items.filter((_, i) => !repeats.some(r => r.i === i)).map(it => `"${it.headline}"`).join('; ')}.`).catch(() => []);
      const fresh = checkAgainstHistory(swap, past);
      const usable = fresh.items.filter((_, i) => !fresh.repeats.some(r => r.i === i));
      const repeatIdx = new Set(repeats.map(r => r.i));
      const kept = items.filter((_, i) => !repeatIdx.has(i));
      replaced = Math.min(usable.length, repeats.length);
      items = [...kept, ...usable.slice(0, repeats.length)];
    }
    if (!items.length) throw new Error('Every story repeated earlier coverage');
    const sourcing = keepSourced(items);
    const first = await factCheckStories(items, checkOpts);
    const backups = await backupsReady;
    const fresh = backups.items.filter(b => !items.some(x => headlineOverlap(b.headline, x.headline) >= REPEAT_THRESHOLD));
    let chosen = fillStories(first.items, fresh);
    // Below the floor: one more search, for stories whose sources can be read
    // in full (v4.23.0).
    let rescue = { items: [], reports: [] };
    if (chosen.length < STORY_FLOOR && Date.now() - started < RESCUE_START_BY_MS) {
      const triedSoFar = [...items, ...backups.items, ...backups.reports.map(r => ({ headline: r.headline }))];
      rescue = await ask(`${widerPrompt(history, { need: WIDER_TARGET, kept: chosen, tried: triedSoFar })}

This issue is short of stories that could be confirmed. Choose only stories whose source page states every fact you use, and that is openly readable without a subscription: company newsrooms and press releases, research reports, regulators and government sites, and open news sites.`)
        .catch(() => [])
        .then(more => {
          const f = checkAgainstHistory(more, past);
          return f.items.filter((_, i) => !f.repeats.some(r => r.i === i)).filter(it => ![...chosen, ...items].some(x => headlineOverlap(it.headline, x.headline) >= REPEAT_THRESHOLD));
        })
        .then(usable => factCheckStories(usable, checkOpts))
        .catch(() => ({ items: [], reports: [] }));
      chosen = fillStories(chosen, rescue.items);
    }
    const widened = chosen.length - Math.min(first.items.length, WIDER_TARGET);
    const checked = { items: chosen, reports: [...first.reports, ...backups.reports.map(r => ({ ...r, wider: true, used: chosen.some(c => c.headline === r.headline) })), ...rescue.reports.map(r => ({ ...r, wider: true, rescue: true, used: chosen.some(c => c.headline === r.headline) }))] };
    const parsed = { items: checked.items };
    const refreshedAt = new Date().toISOString();
    const report = { checkedAt: refreshedAt, stories: checked.reports, passed: parsed.items.length };

    // Upsert into Supabase: the stories in row 1, the fact-check report in row 2.
    const upsert = (id, rowItems) => fetch(`${supabaseUrl}/rest/v1/stay_conscious_cache`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Prefer': 'resolution=merge-duplicates',
      },
      body: JSON.stringify({ id, items: rowItems, refreshed_at: refreshedAt }),
    });
    const upsertRes = await upsert(STORY_ROW, parsed.items);
    if (!upsertRes.ok) {
      const err = await upsertRes.json().catch(() => ({}));
      throw new Error(err.message || `Supabase upsert error ${upsertRes.status}`);
    }
    await upsert(REPORT_ROW, [report]).catch(() => null);   // for the draft panel; the issue does not depend on it

    return res.status(200).json({
      success: true,
      itemCount: parsed.items.length,
      sources: { sourced: items.length - sourcing.dropped, droppedUnsourced: sourcing.dropped },
      factCheck: { widened, passed: report.passed, dropped: report.stories.filter(r => r.outcome === 'dropped').length, sentencesRemoved: report.stories.reduce((n, r) => n + r.removed.length, 0) },
      history: { pastStories: past.length, followUps: parsed.items.filter(i => i.followUp).length, repeatsReplaced: replaced, repeatsDropped: repeats.length - replaced },
      refreshedAt: new Date().toISOString(),
    });

  } catch (error) {
    console.error('Stay Conscious refresh failed:', error);
    return res.status(500).json({ error: error.message });
  }
}
