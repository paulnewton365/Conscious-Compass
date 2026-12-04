// The AI engines chart, shared by the report page and the Word download
// (v4.25.6): engine colours, the key that says what the scores mean, and a
// fixed-size SVG of the chart for the Word file, which cannot hold live
// page markup. The page draws its own markup from the same data.
import { AI_ENGINES, convergenceFrom } from './aiConvergence.js';

export const ENGINE_COLORS = { claude: '#257de0', chatgpt: '#f47230', gemini: '#00b894', perplexity: '#f2a600', copilot: '#ee7fac', grok: '#008a17' };
export const AGREE_WORDS = { converge: 'Agree', mixed: 'Mixed', diverge: 'Split' };
export const AI_CHART_TITLE = 'How the AI engines see the brand';
export const AI_CHART_CAPTION = 'How each AI engine describes the brand, question by question. Each dot is one engine; the band runs from the lowest engine score to the highest, so the wider it is, the more the engines disagree.';
export const AI_CHART_KEY = [
  ['The score', '1 to 10 for how clear, specific, well evidenced and favorable a picture of the brand each engine gives on that question. 1 is vague, wrong or unfavorable; 10 is clear, accurate and favorable.'],
  ['Agreement', 'The gap between the highest and lowest engine score. Agree: 2 points or less. Mixed: 3 to 4. Split: 5 or more.'],
  ['Convergence', '100 means every engine scored every question alike. Where engines agree, it adds up to 2 points to the Compass attributes that question informs, and a split takes off up to 4.'],
];
export const SCALE_ENDS = ['Vague or unfavorable', 'Clear and favorable'];
export const informsText = (attrs = []) => (attrs.length ? `Informs ${attrs.map(a => a.charAt(0) + a.slice(1).toLowerCase()).join(', ')}` : '');
export const engineName = (k) => AI_ENGINES.find(e => e.key === k)?.name || k;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The chart as a standalone SVG, in the report's palette and type. Returns
// { svg, width, height } or null when no engine was scored.
export function aiEngineChartSvg(engineScores) {
  const conv = convergenceFrom(engineScores);
  if (!conv.engineKeys.length) return null;
  const SANS = "'Hanken Grotesk', Arial, Helvetica, sans-serif";
  const INK = '#15171A', BODY = '#2E3238', MUTED = '#5B6068', FAINT = '#8A8E95', RULE = '#DEDAD2', SEP = '#C9C4BA', POS = '#2F6B55', WARN = '#8C5A0B', PAPER = '#FBFAF7';
  const W = 1000, labelW = 270, agreeW = 110, gap = 28;
  const plotL = labelW + gap, plotR = W - agreeW - gap, plotW = plotR - plotL;
  const legendH = 40, axisH = 34, rowH = 58, scaleH = 34;
  const top = legendH + axisH;
  const H = top + conv.points.length * rowH + scaleH;
  const x = (v) => plotL + ((v - 1) / 9) * plotW;
  const out = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${SANS}">`);
  out.push(`<rect width="${W}" height="${H}" fill="${PAPER}"/>`);
  // Legend.
  let lx = 0;
  conv.engineKeys.forEach(k => {
    const name = engineName(k);
    out.push(`<circle cx="${lx + 6}" cy="16" r="6" fill="${ENGINE_COLORS[k] || MUTED}"/><text x="${lx + 18}" y="21" font-size="15" fill="${BODY}">${esc(name)}</text>`);
    lx += 44 + name.length * 8.4;
  });
  // Axis row.
  out.push(`<text x="0" y="${legendH + 21}" font-size="12" font-weight="600" letter-spacing="1.4" fill="${MUTED}">QUESTION</text>`);
  out.push(`<text x="${W}" y="${legendH + 21}" text-anchor="end" font-size="12" font-weight="600" letter-spacing="1.4" fill="${MUTED}">AGREEMENT</text>`);
  [1, 4, 7, 10].forEach(t => out.push(`<text x="${x(t)}" y="${legendH + 21}" text-anchor="middle" font-size="13" fill="${FAINT}">${t}</text>`));
  out.push(`<line x1="0" x2="${W}" y1="${top}" y2="${top}" stroke="${INK}" stroke-width="1.2"/>`);
  // Rows.
  conv.points.forEach((p, i) => {
    const y0 = top + i * rowH, cy = y0 + rowH / 2;
    [1, 4, 7, 10].forEach(t => out.push(`<line x1="${x(t)}" x2="${x(t)}" y1="${y0}" y2="${y0 + rowH}" stroke="${RULE}" stroke-width="1"/>`));
    const informs = informsText(p.attrs);
    out.push(`<text x="0" y="${informs ? cy - 3 : cy + 6}" font-size="16" fill="${INK}">${esc(p.label)}</text>`);
    if (informs) out.push(`<text x="0" y="${cy + 17}" font-size="13" fill="${FAINT}">${esc(informs)}</text>`);
    if (p.min != null && p.max != null) out.push(`<rect x="${x(p.min)}" y="${cy - 2.5}" width="${Math.max(0, x(p.max) - x(p.min))}" height="5" rx="2.5" fill="${SEP}"/>`);
    const vals = conv.engineKeys.filter(k => p.scores[k] != null);
    vals.forEach(k => {
      const same = vals.filter(o => p.scores[o] === p.scores[k]);
      const off = (same.indexOf(k) - (same.length - 1) / 2) * 15;
      out.push(`<circle cx="${(x(p.scores[k]) + off).toFixed(1)}" cy="${cy}" r="6.5" fill="${ENGINE_COLORS[k] || MUTED}" stroke="${PAPER}" stroke-width="2.5"/>`);
    });
    const color = p.agreement === 'converge' ? POS : p.agreement === 'diverge' ? WARN : MUTED;
    if (p.spread == null) out.push(`<text x="${W}" y="${cy + 5}" text-anchor="end" font-size="13" fill="${MUTED}">n/a</text>`);
    else {
      out.push(`<text x="${W}" y="${cy - 3}" text-anchor="end" font-size="13" font-weight="600" letter-spacing="1.3" fill="${color}">${AGREE_WORDS[p.agreement].toUpperCase()}</text>`);
      out.push(`<text x="${W}" y="${cy + 15}" text-anchor="end" font-size="13" fill="${FAINT}">spread ${p.spread}</text>`);
    }
    out.push(`<line x1="0" x2="${W}" y1="${y0 + rowH}" y2="${y0 + rowH}" stroke="${RULE}" stroke-width="1"/>`);
  });
  // Scale ends.
  const ys = top + conv.points.length * rowH + 22;
  out.push(`<text x="${plotL}" y="${ys}" font-size="13" fill="${MUTED}">${SCALE_ENDS[0]}</text>`);
  out.push(`<text x="${plotR}" y="${ys}" text-anchor="end" font-size="13" fill="${MUTED}">${SCALE_ENDS[1]}</text>`);
  out.push('</svg>');
  return { svg: out.join(''), width: W, height: H, conv };
}
