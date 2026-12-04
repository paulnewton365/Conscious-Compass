import { writeFileSync } from 'node:fs';
const ch = await import('../../src/lib/aiEngineChart.js');
const ac = await import('../../src/lib/aiConvergence.js');
const S = { claude: [8,8,8,7,7,8,8,7,7], chatgpt: [8,8,7,7,7,6,7,7,7], gemini: [8,8,8,7,7,7,7,7,6], perplexity: [8,7,7,6,7,8,8,7,7], copilot: [7,7,7,6,7,2,6,5,7], grok: [7,7,7,6,7,7,6,7,7] };
const engines = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, { scores: Object.fromEntries(ac.QUERY_POINTS.map((p, i) => [p.id, v[i]])) }]));
const o = ch.aiEngineChartSvg({ engines });
writeFileSync('/home/claude/shots/ai-docx.svg', o.svg);
