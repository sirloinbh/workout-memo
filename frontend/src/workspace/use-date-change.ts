import { useEffect, useRef } from 'react';

import { today } from './model';

/**
 * #732: an app left open past midnight still shows the old day. `onChange` runs when the app comes back to the
 * foreground on another date (Asia/Seoul) than the last one seen; the returned function makes the same check at once.
 */
export function useDateChange(onChange: (previous: string, now: string) => void) {
  const known = useRef(today());
  const run = useRef(onChange);
  useEffect(() => {
    run.current = onChange;
  });
  const check = useRef(() => {
    const now = today();
    const previous = known.current;
    if (now === previous) return;
    known.current = now;
    run.current(previous, now);
  });
  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === 'visible') check.current();
    };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, []);
  return () => check.current();
}
