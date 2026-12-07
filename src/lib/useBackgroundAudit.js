// A Perplexity background audit saved under one prefix (v5.4.0): <prefix>Audit
// ({ audit, ranAt }) and <prefix>Run while it runs, so it is picked up again
// on return. Used for paid media; the same shape as the proof audit.
import { useEffect, useRef, useState } from 'react';
import { startMediaAudit, waitForMediaAudit } from './mediaAudit.js';

export function useBackgroundAudit({ kind, prefix, normalize, label, data = {}, setData, input }) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState(null);
  const stop = useRef(false);
  const inputRef = useRef(input);
  const setRef = useRef(setData);
  useEffect(() => { inputRef.current = input; setRef.current = setData; });
  const keep = (audit) => setRef.current({ [`${prefix}Audit`]: { audit, ranAt: new Date().toISOString() }, [`${prefix}Run`]: null });
  const follow = async (id, startedAt) => {
    setRunning(true);
    const res = await waitForMediaAudit(id, { startedAt, shouldStop: () => stop.current, onTick: (ms) => setElapsed(ms), normalize });
    if (res.status === 'stopped') return;
    setRunning(false);
    if (res.status === 'completed' && res.audit) keep(res.audit);
    else { setError(res.error || `The ${label} did not finish.`); setRef.current({ [`${prefix}Run`]: null }); }
  };
  const run = async () => {
    setError(null); setRunning(true); setElapsed(0);
    const start = await startMediaAudit({ kind, ...inputRef.current });
    if (start.status === 'completed' && start.audit) { setRunning(false); const a = normalize(start.audit); if (a) keep(a); else setError(`The ${label} finished but could not be read.`); return; }
    if (start.status === 'failed' || !start.id) {
      setRunning(false);
      setError(start.notConfigured ? 'Perplexity is not set up: PERPLEXITY_API_KEY needs adding in Vercel.' : `The ${label} could not start: ${start.error || 'unknown error'}.`);
      return;
    }
    const startedAt = Date.now();
    setRef.current({ [`${prefix}Run`]: { id: start.id, startedAt } });
    follow(start.id, startedAt);
  };
  useEffect(() => {
    stop.current = false;
    const r = data[`${prefix}Run`];
    const t = r?.id ? setTimeout(() => follow(r.id, r.startedAt || Date.now()), 0) : null;
    return () => { stop.current = true; if (t) clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { running, elapsed, error, run, audit: normalize(data[`${prefix}Audit`]?.audit), ranAt: data[`${prefix}Audit`]?.ranAt || null };
}
