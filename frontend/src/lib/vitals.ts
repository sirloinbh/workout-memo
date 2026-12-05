// Managed file. Edit it in sirloinbh/project-standards templates/vitals/frontend/src/lib/
// Browser side of the real-use Web Vitals (#1344): LCP, INP and CLS from PerformanceObserver, sent once per page view when the page is
// hidden, to the app's own `POST /api/vitals`. No package and no third party. Docs: docs/web-vitals.md in project-standards.
//
//   reportWebVitals();   // once, in main.tsx
export type VitalMetrics = { LCP?: number; INP?: number; CLS?: number };

type LayoutShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean };
type EventTimingEntry = PerformanceEntry & { interactionId?: number };
/** `durationThreshold` (Event Timing) is not in the DOM typings yet. */
type ObserveOptions = PerformanceObserverInit & { durationThreshold?: number };

/** `phone` for a narrow or touch-first screen, else `desktop`. */
export function deviceKind(
  win: Pick<Window, 'innerWidth' | 'matchMedia'> = window,
): 'phone' | 'desktop' {
  return win.innerWidth < 768 || win.matchMedia('(pointer: coarse)').matches ? 'phone' : 'desktop';
}

/**
 * Collects the three metrics. CLS is the largest burst of layout shifts (shifts less than 1 s apart, a burst at most 5 s long, shifts right
 * after input ignored), INP the slowest interaction, LCP the last largest-contentful-paint candidate.
 */
export function observeVitals(
  observe: (
    type: string,
    onEntries: (entries: PerformanceEntry[]) => void,
    options?: ObserveOptions,
  ) => void,
): () => VitalMetrics {
  const metrics: VitalMetrics = {};
  let burst = 0;
  let burstStart = 0;
  let lastShift = 0;
  observe('largest-contentful-paint', (entries) => {
    const last = entries.at(-1);
    if (last) metrics.LCP = last.startTime;
  });
  observe('layout-shift', (entries) => {
    for (const entry of entries as LayoutShiftEntry[]) {
      if (entry.hadRecentInput) continue;
      if (burst > 0 && entry.startTime - lastShift < 1000 && entry.startTime - burstStart < 5000)
        burst += entry.value;
      else {
        burst = entry.value;
        burstStart = entry.startTime;
      }
      lastShift = entry.startTime;
      metrics.CLS = Math.max(metrics.CLS ?? 0, burst);
    }
  });
  observe(
    'event',
    (entries) => {
      for (const entry of entries as EventTimingEntry[]) {
        if (entry.interactionId) metrics.INP = Math.max(metrics.INP ?? 0, entry.duration);
      }
    },
    { durationThreshold: 40 },
  );
  return () => ({ ...metrics });
}

function browserObserve(
  type: string,
  onEntries: (entries: PerformanceEntry[]) => void,
  options: ObserveOptions = {},
): void {
  try {
    new PerformanceObserver((list) => onEntries(list.getEntries())).observe({
      type,
      buffered: true,
      ...options,
    });
  } catch {
    // The browser does not know this entry type (Safari has no LCP before 17): that metric stays out of the beacon.
  }
}

/** Starts the collection. The beacon goes out once, when the page is first hidden; a page with no metric sends nothing. */
export function reportWebVitals(url = '/api/vitals'): void {
  if (typeof PerformanceObserver === 'undefined' || typeof navigator === 'undefined') return;
  const read = observeVitals(browserObserve);
  let sent = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || sent) return;
    const metrics = read();
    if (Object.keys(metrics).length === 0) return;
    sent = true;
    const body = JSON.stringify({ device: deviceKind(), path: location.pathname, metrics });
    // sendBeacon survives the page closing; the Blob type makes it a JSON request the API parses.
    navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
  });
}
