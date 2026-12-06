// Third-party proof of purpose, a Perplexity background audit on the earned
// step (v4.27.0). Saved as proofAudit (structured, what the report and
// scoring read) and proofContent (the text the analysis reads); the run id is
// kept while it runs so it is picked up again on return.
import { useEffect, useRef, useState } from 'react';
import { startMediaAudit, waitForMediaAudit } from './mediaAudit.js';
import { normalizeProof, proofText } from './outsideIn.js';

export function useProofAudit({ data = {}, setData, input }) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState(null);
  const stop = useRef(false);
  const inputRef = useRef(input);
  const setRef = useRef(setData);
  useEffect(() => { inputRef.current = input; setRef.current = setData; });

  const keep = (audit) => {
    const ranAt = new Date().toISOString();
    setRef.current({ proofAudit: { audit, ranAt }, proofContent: proofText(audit, { ranAt }), proofRun: null });
  };
  const follow = async (id, startedAt) => {
    setRunning(true);
    const res = await waitForMediaAudit(id, { startedAt, shouldStop: () => stop.current, onTick: (ms) => setElapsed(ms), normalize: normalizeProof });
    if (res.status === 'stopped') return;
    setRunning(false);
    if (res.status === 'completed' && res.audit) keep(res.audit);
    else { setError(res.error || 'The proof check did not finish.'); setRef.current({ proofRun: null }); }
  };
  const run = async () => {
    setError(null);
    setRunning(true);
    setElapsed(0);
    const start = await startMediaAudit({ kind: 'proof', ...inputRef.current });
    if (start.status === 'completed' && start.audit) { setRunning(false); const a = normalizeProof(start.audit); if (a) keep(a); else setError('The check finished but could not be read.'); return; }
    if (start.status === 'failed' || !start.id) {
      setRunning(false);
      setError(start.notConfigured ? 'Perplexity is not set up: PERPLEXITY_API_KEY needs adding in Vercel.' : `The proof check could not start: ${start.error || 'unknown error'}.`);
      return;
    }
    const startedAt = Date.now();
    setRef.current({ proofRun: { id: start.id, startedAt } });
    follow(start.id, startedAt);
  };
  useEffect(() => {
    stop.current = false;
    const r = data.proofRun;
    const t = r?.id ? setTimeout(() => follow(r.id, r.startedAt || Date.now()), 0) : null;
    return () => { stop.current = true; if (t) clearTimeout(t); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { running, elapsed, error, run, audit: normalizeProof(data.proofAudit?.audit), ranAt: data.proofAudit?.ranAt || null };
}
