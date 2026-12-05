import { useEffect, useState } from "react";

// The API host sleeps when idle (Render free tier), so the first request after
// a quiet spell can take up to a minute. Returns true once a request has been
// pending for a few seconds, so the UI can say so instead of showing a silent
// spinner that looks broken.
export const SLOW_AFTER_MS = 4000;

export default function useSlowNotice(waiting: boolean, afterMs = SLOW_AFTER_MS) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSlow(true), afterMs);
    return () => window.clearTimeout(t);
  }, [waiting, afterMs]);
  return slow;
}
