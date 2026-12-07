// What ChatGPT tells a buyer (v5.5.0, teaser method 2.15). One question, put
// the way a buyer would put it, through the OpenAI Responses API with web
// search (api/outside-in.js, check 'research', engine 'chatgpt'). Optional:
// without a key or on failure the teaser goes on without it.

export const chatgptBuyerPrompt = ({ brand, url, industry = '' }) => `I'm considering working with ${brand} (${url})${industry ? `, in ${industry}` : ''}. Search the web, then tell me: what do they do, how well regarded are they, can I trust what they say about themselves (including any purpose or sustainability claims), and how do they compare with the alternatives I should look at? About 250 words, plain prose, no headings.`;

// Markdown and citation marks out, for a clean excerpt.
export const plainText = (t) => String(t || '')
  .replace(/\n\nSources:\n[\s\S]*$/, '')
  .replace(/\[([^\]]+)\]\((?:https?:)?[^)]*\)/g, '$1')
  .replace(/\((?:https?:\/\/|www\.)[^)]*\)/g, '')
  .replace(/https?:\/\/\S+/g, '')
  .replace(/[*_`#>]+/g, '')
  .replace(/^\s*[-•]\s+/gm, '')
  .replace(/[ \t]+/g, ' ')
  .replace(/ ([.,;:])/g, '$1')
  .trim();

// The opening of the answer, cut at a sentence end, about 480 characters.
export function excerptOf(text, max = 480) {
  const flat = plainText(text).replace(/\s*\n+\s*/g, ' ');
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return end > 120 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}...`;
}

export async function teaserChatGPT({ brandName, websiteUrl, industryName = '' }, fetchImpl = fetch) {
  try {
    const r = await fetchImpl('/api/outside-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ check: 'research', engine: 'chatgpt', prompt: chatgptBuyerPrompt({ brand: brandName, url: websiteUrl, industry: industryName }) }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { status: 'failed', error: d.notConfigured ? 'OPENAI_API_KEY is not set.' : (d.error || `HTTP ${r.status}`) };
    if (!String(d.text || '').trim()) return { status: 'failed', error: 'ChatGPT returned an empty answer.' };
    return { status: 'ok', text: String(d.text).slice(0, 8000), links: (d.links || []).slice(0, 15), model: d.model || null, askedAt: new Date().toISOString() };
  } catch (e) { return { status: 'failed', error: e.message }; }
}

export const chatgptPromptBlock = (v) => (v?.status === 'ok' ? `WHAT CHATGPT TELLS A BUYER (asked as a prospective customer would ask it, through the OpenAI API with web search; this is close to what someone researching the brand in ChatGPT reads):
${plainText(v.text).slice(0, 3500)}
Use it for AWARE and AWAKE (is the brand described the way it describes itself, and as current?) and for the trust and reputation reads (does ChatGPT vouch for its claims, hedge them or not know them?). It overlaps the AI reputation read, so count each point once.` : '');

// What the client sees: an excerpt, the date and how many sources it cited.
export function clientChatGPTView(v) {
  if (v?.status !== 'ok' || !v.text) return null;
  const excerpt = excerptOf(v.text);
  return excerpt.length > 40 ? { excerpt, askedAt: v.askedAt || null, sources: (v.links || []).length } : null;
}

export const chatgptViewLine = (c) => `${c.excerpt}${c.askedAt ? ` (ChatGPT, asked ${String(c.askedAt).slice(0, 10)}${c.sources ? `, citing ${c.sources} source${c.sources === 1 ? '' : 's'}` : ''}.)` : ''}`;
