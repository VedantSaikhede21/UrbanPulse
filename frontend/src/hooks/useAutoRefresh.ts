import { useEffect, useRef } from 'react';

/** Re-run `refresh` on a timer while the tab is visible, and on focus or reconnect. */
export function useAutoRefresh(refresh: () => void, everyMs: number) {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    const run = () => {
      if (document.visibilityState === 'visible') latest.current();
    };
    const id = setInterval(run, everyMs);
    window.addEventListener('focus', run);
    window.addEventListener('online', run);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', run);
      window.removeEventListener('online', run);
    };
  }, [everyMs]);
}
