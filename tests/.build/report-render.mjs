import { JSDOM } from 'jsdom';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://compass.test/' });
globalThis.window = dom.window;
for (const k of Object.getOwnPropertyNames(dom.window)) { if (k in globalThis) continue; try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch {} }
const React = (await import('react')).default;
const server = await import('react-dom/server');
const App = await import('./app.bundle.mjs');
const rubric = await import('../../src/data/rubric.js');
const ac = await import('../../src/lib/aiConvergence.js');
const css = readdirSync('dist/assets').filter(f => f.endsWith('.css')).map(f => readFileSync('dist/assets/' + f, 'utf8')).join('\n');
const scores = {};
rubric.ATTRIBUTES.forEach((a, i) => { scores[a.id] = { score: [58, 64, 51, 46, 55, 43, 40, 62][i], findings: `${a.name} reads as credible in trade press, with named client results on the homepage. The voice is clear but cautious, and purpose language sits on a separate page rather than in the product story.`, impact: 'Raising this would lift trust with utility buyers.' }; });
Object.assign(scores, {
  headline: 'A credible operator whose purpose is told beside the business, not inside it.',
  summary: 'Quaise is trusted by trade press and investors for its technical progress. Its story of why it matters sits apart from what it sells.',
  sustainabilityNarrative: {
    present: true,
    summary: 'Sustainability is the reason the company exists, but the site tells it as engineering milestones. The climate case is implied rather than made, and the hard trade-offs of deep drilling go unmentioned.',
    progress: 'moderate', voice: 'audible',
    verdict: { label: 'Surfacing', meaning: 'The narrative is present and credible, but not yet the lead.' },
    tenets: { inside: { level: 'surfacing', reason: 'Climate purpose appears in the about page and investor material, but not on product pages.' }, engine: { level: 'breaking', reason: 'Framed as abundance and progress, never sacrifice.' }, identity: { level: 'surfacing', reason: 'Partly tied to identity through the "energy anywhere" line.' }, personality: { level: 'buried', reason: 'Generic visual language: globes, gradients, stock drilling rigs.' }, scars: { level: 'buried', reason: 'No candour about timelines, cost or failure modes.' }, proof: { level: 'surfacing', reason: 'Some proof through the field test, little on outcomes.' } },
  },
});
const engines = Object.fromEntries(Object.entries({ claude: [8,8,8,7,7,8,8,7,7], chatgpt: [8,8,7,7,7,6,7,7,7], gemini: [8,8,8,7,7,7,7,7,6], perplexity: [8,7,7,6,7,8,8,7,7], copilot: [7,7,7,6,7,5,6,5,7], grok: [7,7,7,6,7,7,6,7,7] }).map(([k, v]) => [k, { scores: Object.fromEntries(ac.QUERY_POINTS.map((p, i) => [p.id, v[i]])) }]));
const payload = App.makeClientPayload({ project: { brandName: 'Quaise Energy', websiteUrl: 'https://quaise.com', industry: 'energy', date: '2026-12-04' }, scores, benchmark: null, engineScores: { engines, notes: {} } });
payload.audienceQuestions = {
  mode: 'full', location: 'United States', gatheredAt: '2026-12-01T00:00:00Z',
  intro: 'What people search for about deep geothermal, and where Quaise could answer. Each idea groups real questions from Google\'s People also ask.',
  ideas: [
    { title: 'How deep geothermal works, in five minutes', gap: 'missing', gapLabel: 'Not on the site', format: 'Explainer video', channel: 'YouTube', attribute: 'Cogent', earnedCreative: false, questions: ['How does deep geothermal energy work?', 'How deep do you have to drill for geothermal?', 'Is geothermal energy renewable?'], why: 'The most asked questions in the category, and the site answers none of them plainly.' },
    { title: 'What a gigawatt of superhot rock means for a town', gap: 'buried', gapLabel: 'Not on main pages', format: 'Feature article', channel: 'Website', attribute: 'Visionary', earnedCreative: true, questions: ['Can geothermal power a whole city?', 'How much land does a geothermal plant need?'], why: 'Turns engineering into a future people can picture, a natural earned story.' },
    { title: 'The honest risks of drilling 20 km down', gap: 'missing', gapLabel: 'Not on the site', format: 'Q&A', channel: 'LinkedIn', attribute: 'Reflective', earnedCreative: false, questions: ['Does deep geothermal cause earthquakes?', 'Is geothermal drilling safe?', 'What are the disadvantages of geothermal energy?'], why: 'Candour about risk is missing, and critics fill the gap.' },
    { title: 'Geothermal versus nuclear and solar on cost', gap: 'partial', gapLabel: 'Partly answered', format: 'Comparison page', channel: 'Website', attribute: 'Intentional', earnedCreative: false, questions: ['Is geothermal cheaper than solar?', 'Geothermal vs nuclear: which is better?'], why: 'Buyers compare; the site never does.' },
  ],
};
const html = server.renderToStaticMarkup(React.createElement(App.ClientReportView, { payload }));
writeFileSync('/home/claude/shots/report.html', `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`);
console.log('ok', html.length);
