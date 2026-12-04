// Runs a Grok X audit on its step (v4.24.0). One call that takes a minute or
// two; the result is saved with the step as grokContent (the editable
// report the analysis reads) and grokAudit (the structured answer scoring
// reads).
import { useEffect, useRef, useState } from 'react';
import { runGrokAudit, grokAuditText, normalizeGrokAudit } from './grokAudits.js';

export function useGrokAudit({ kind, data = {}, setData, input }) {
  const [text, setTextState] = useState(() => data.grokContent || (data.grokAudit?.audit ? grokAuditText(data.grokAudit.audit, kind, { ranAt: data.grokAudit.ranAt, postsFetched: data.grokAudit.postsFetched }) : ''));
  const textRef = useRef(text);
  // Save a rebuilt report once, so scoring and the readouts see it too.
  const rebuilt = useRef(!data.grokContent && !!text);
  useEffect(() => {
    if (rebuilt.current) { rebuilt.current = false; setData({ grokContent: textRef.current }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);
  // Seconds since the run began, shown while it runs (v4.24.8).
  const [startedAt, setStartedAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  const inputRef = useRef(input);
  const setRef = useRef(setData);
  useEffect(() => { inputRef.current = input; setRef.current = setData; });

  const run = async () => {
    if (text.trim() && !window.confirm('Run the Grok X audit again? This replaces the current audit, including any corrections made to it.')) return;
    setError(null);
    setStartedAt(Date.now());
    setNow(Date.now());
    setRunning(true);
    const inp = typeof inputRef.current === 'function' ? inputRef.current() : inputRef.current;
    const res = await runGrokAudit({ kind, ...inp });
    setRunning(false);
    if (res.status !== 'completed') {
      setError(res.notConfigured ? 'Grok is not set up: XAI_API_KEY needs adding in Vercel.' : `The X audit did not finish: ${res.error || 'unknown error'}.`);
      return;
    }
    const ranAt = new Date().toISOString();
    const t = grokAuditText(res.audit, kind, { ranAt, postsFetched: res.postsFetched, brand: inp?.brand });
    setTextState(t);
    textRef.current = t;
    setRef.current({ grokContent: t, grokAudit: { audit: res.audit, ranAt, citations: res.citations || [], postsFetched: res.postsFetched ?? null, cost: res.cost ?? null } });
  };

  return {
    text,
    setText: (v) => { setTextState(v); textRef.current = v; setRef.current({ grokContent: v }); },
    latest: () => textRef.current || '',
    running, error, run,
    elapsed: running && startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0,
    audit: normalizeGrokAudit(data.grokAudit?.audit, kind),
    ranAt: data.grokAudit?.ranAt || null,
    postsFetched: data.grokAudit?.postsFetched ?? null,
  };
}
