// Channels beyond the main four, on the social step (v4.28.0). Three reads
// run side by side and land in one place:
//
// - the scan (api/channels.js): Bluesky, Podcast Index, the brand's feed,
//   Hacker News and review sites, in under a minute;
// - the Perplexity channels audit (a background run of a few minutes):
//   leaders, TikTok, Facebook, Threads, the newsletter and G2 or Capterra;
// - Grok on the leaders' X accounts, a minute or two.
//
// Saved as channelsScan, channelsAudit, channelsLeadersX and channelsContent
// (the text the analysis reads, rebuilt as each read lands unless the
// assessor has corrected it). A Perplexity run in flight is kept as
// channelsRun and picked up again on return.
import { useEffect, useRef, useState } from 'react';
import { startMediaAudit, waitForMediaAudit } from './mediaAudit.js';
import { normalizeChannelsAudit, normalizeLeadersX, channelsText } from './channels.js';

export const leaderList = (text) => String(text || '').split(/\n|;/).map(s => s.trim()).filter(Boolean).slice(0, 3);

export async function runChannelScan(body, fetchImpl = fetch) {
  try {
    const r = await fetchImpl('/api/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ check: 'scan', ...body }) });
    const d = await r.json().catch(() => ({}));
    return r.ok ? d : { error: d.error || `HTTP ${r.status}` };
  } catch (e) { return { error: e.message || 'unreachable' }; }
}
export async function runLeadersX(body, fetchImpl = fetch) {
  try {
    const r = await fetchImpl('/api/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ check: 'leadersX', ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return { error: d.notConfigured ? 'Grok is not set up: XAI_API_KEY needs adding in Vercel.' : (d.error || `HTTP ${r.status}`) };
    const n = normalizeLeadersX(d);
    return n || { error: 'Grok found no leader accounts it could confirm.' };
  } catch (e) { return { error: e.message || 'unreachable' }; }
}

// The teaser's light read (method 2.12): Bluesky, podcasts, the feed and
// Hacker News. Free and quick; no SerpApi, Perplexity or Grok.
export async function teaserChannels({ brandName, websiteUrl }, fetchImpl = fetch) {
  const out = await runChannelScan({ brand: brandName, url: websiteUrl, parts: { bluesky: true, podcasts: true, newsletter: true, hackerNews: true } }, fetchImpl);
  if (out.error) return { status: 'failed', error: out.error };
  const any = out.bluesky || out.podcasts || out.newsletter || out.hackerNews;
  return any ? { status: 'ok', scan: out } : { status: 'failed', error: (out.notes || []).join(' ') || 'No channel could be read.' };
}

export function useChannels({ data = {}, setData, project = {} }) {
  const [busy, setBusy] = useState({ scan: false, audit: false, x: false });
  const [elapsed, setElapsed] = useState(0);
  const [errors, setErrors] = useState({});
  const stop = useRef(false);
  const dataRef = useRef(data);
  const setRef = useRef(setData);
  const projectRef = useRef(project);
  useEffect(() => { dataRef.current = data; setRef.current = setData; projectRef.current = project; });

  // Save a piece and rebuild the text from everything saved so far.
  const save = (patch) => {
    const next = { ...dataRef.current, ...patch };
    dataRef.current = next;
    const text = channelsText({ scan: next.channelsScan, audit: next.channelsAudit?.audit, leadersX: next.channelsLeadersX?.data }, { ranAt: new Date().toISOString() });
    setRef.current({ ...patch, ...(next.channelsEdited ? {} : { channelsContent: text }) });
  };
  const inputs = () => {
    const d = dataRef.current; const p = projectRef.current;
    return { brand: p.brandName, url: p.websiteUrl, leaders: leaderList(d.channelsLeaders), blueskyHandle: d.channelsBlueskyHandle || '', newsletterUrl: d.channelsNewsletterUrl || '' };
  };
  const followAudit = async (id, startedAt) => {
    setBusy(b => ({ ...b, audit: true }));
    const res = await waitForMediaAudit(id, { startedAt, shouldStop: () => stop.current, onTick: (ms) => setElapsed(ms), normalize: normalizeChannelsAudit });
    if (res.status === 'stopped') return;
    setBusy(b => ({ ...b, audit: false }));
    if (res.status === 'completed' && res.audit) save({ channelsAudit: { audit: res.audit, ranAt: new Date().toISOString() }, channelsRun: null });
    else { setErrors(e => ({ ...e, audit: res.error || 'The channels audit did not finish.' })); setRef.current({ channelsRun: null }); }
  };

  const runScan = async () => {
    setBusy(b => ({ ...b, scan: true }));
    const d = dataRef.current; const i = inputs();
    const out = await runChannelScan({ ...i, parts: { bluesky: true, podcasts: true, newsletter: true, hackerNews: true, reviews: { google: d.channelsReviews?.google ?? true, apps: !!d.channelsReviews?.apps } } });
    setBusy(b => ({ ...b, scan: false }));
    if (out.error) { setErrors(e => ({ ...e, scan: out.error })); return; }
    save({ channelsScan: out });
  };
  const runAudit = async () => {
    setBusy(b => ({ ...b, audit: true }));
    setElapsed(0);
    const p = projectRef.current; const i = inputs();
    const start = await startMediaAudit({ kind: 'channels', brand: i.brand, url: i.url, businessModel: p.businessModel || '', context: p.assessorContext || '', leaders: i.leaders });
    if (start.status === 'completed' && start.audit) { setBusy(b => ({ ...b, audit: false })); const a = normalizeChannelsAudit(start.audit); if (a) save({ channelsAudit: { audit: a, ranAt: new Date().toISOString() } }); return; }
    if (start.status === 'failed' || !start.id) {
      setBusy(b => ({ ...b, audit: false }));
      setErrors(e => ({ ...e, audit: start.notConfigured ? 'Perplexity is not set up: PERPLEXITY_API_KEY needs adding in Vercel.' : `The channels audit could not start: ${start.error || 'unknown error'}.` }));
      return;
    }
    const startedAt = Date.now();
    setRef.current({ channelsRun: { id: start.id, startedAt } });
    followAudit(start.id, startedAt);
  };
  const runX = async () => {
    setBusy(b => ({ ...b, x: true }));
    const out = await runLeadersX(inputs());
    setBusy(b => ({ ...b, x: false }));
    if (out.error) { setErrors(e => ({ ...e, x: out.error })); return; }
    save({ channelsLeadersX: { data: out, ranAt: new Date().toISOString() } });
  };
  // A fresh run rebuilds the text, so a correction is asked about first.
  const run = ({ confirm = () => true } = {}) => {
    if (dataRef.current.channelsEdited) {
      if (!confirm('You have corrected the channels read. Reading the channels again will replace your corrections. Continue?')) return;
      dataRef.current = { ...dataRef.current, channelsEdited: false };
      setRef.current({ channelsEdited: false });
    }
    setErrors({}); runScan(); runAudit(); runX();
  };

  useEffect(() => {
    stop.current = false;
    const r = data.channelsRun;
    const t = r?.id ? setTimeout(() => followAudit(r.id, r.startedAt || Date.now()), 0) : null;
    return () => { stop.current = true; if (t) clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    busy, running: busy.scan || busy.audit || busy.x, elapsed, errors, run,
    scan: data.channelsScan || null,
    audit: normalizeChannelsAudit(data.channelsAudit?.audit),
    leadersX: normalizeLeadersX(data.channelsLeadersX?.data),
    text: data.channelsContent || '',
    // The text the analysis reads, from the latest save.
    latest: () => dataRef.current.channelsContent || '',
  };
}
