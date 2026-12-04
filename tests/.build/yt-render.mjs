import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://compass.test/' });
globalThis.window = dom.window;
for (const k of Object.getOwnPropertyNames(dom.window)) { if (k in globalThis) continue; try { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } catch {} }
const React = (await import('react')).default;
const server = await import('react-dom/server');
const App = await import('./app.bundle.mjs');
const y = await import('../../src/lib/youtubeInsights.js');
const channel = { title: 'Quaise Energy', url: 'https://www.youtube.com/@quaise', subscribers: 10000, videos: 80, views: 900000 };
const metrics = y.computeYouTubeMetrics({ channel, uploads: [{ id: 'a', title: 'A', publishedAt: new Date().toISOString(), seconds: 60, views: 100, likes: 5, comments: 1 }], commentThreads: [{ brandReplied: true }] });
const insights = { channel, metrics, read: null };
const html = server.renderToStaticMarkup(React.createElement(App.SocialMediaAssessment, { assessmentData: { youtubeAuto: y.youtubeText(insights), youtubeInsights: insights }, setAssessmentData() {}, apiKey: 'k', project: { brandName: 'Q', websiteUrl: 'https://q.com' }, onPrev() {}, onNext() {}, onClearScores() {}, onSaveExit() {} }));
console.log(html.includes('so-yt-url') ? 'url field' : 'NO url field (section collapsed?)', html.length);
