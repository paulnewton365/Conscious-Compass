import { JSDOM } from 'jsdom';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://compass.test/' });
globalThis.window = dom.window;
for (const k of Object.getOwnPropertyNames(dom.window)) { if (k in globalThis) continue; try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch {} }
const React = (await import('react')).default;
const server = await import('react-dom/server');
const App = await import('./app.bundle.mjs');
const css = readdirSync('dist/assets').filter(f => f.endsWith('.css')).map(f => readFileSync('dist/assets/' + f, 'utf8')).join('\n');
const pts = ['understanding','purpose','howTheyWork','personality','values','reputation','authenticity','credibility','findability'];
const S = { claude: [8,8,8,7,7,8,8,7,7], chatgpt: [8,8,7,7,7,6,7,7,7], gemini: [8,8,8,7,7,7,7,7,6], perplexity: [8,7,7,6,7,8,8,7,7], copilot: [7,7,7,6,7,5,6,5,7], grok: [7,7,7,6,7,7,6,7,7] };
const engines = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, { scores: Object.fromEntries(pts.map((p, i) => [p, v[i]])), confused: false }]));
const html = server.renderToStaticMarkup(React.createElement('section', { className: 'dc-section', style: { padding: '40px 72px', background: '#FBFAF7' } },
  React.createElement('h2', { className: 'dc-h' }, 'How the AI engines see the brand'),
  React.createElement(App.AiEngineChart, { engineScores: { engines, notes: { reputation: 'Copilot reads old controversy coverage.' } } })));
writeFileSync('/home/claude/shots/ai.html', `<!doctype html><html><head><style>${css}</style></head><body style="background:#FBFAF7">${html}</body></html>`);
console.log('ok');
