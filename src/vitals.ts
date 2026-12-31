() => {
  window.__verifyVitals = {};
  type Metric =
    | import('web-vitals/attribution').LCPMetricWithAttribution
    | import('web-vitals/attribution').INPMetricWithAttribution
    | import('web-vitals/attribution').CLSMetricWithAttribution;
  const report = (metric: Metric) => {
    window.__verifyVitals[metric.name] = metric.value;
    if (metric.name === 'LCP') {
      const { target, url, timeToFirstByte, resourceLoadDelay, resourceLoadDuration, elementRenderDelay } =
        metric.attribution;
      window.__verifyVitals['LCP source'] = [
        target || 'unknown element',
        url,
        `TTFB ${Math.round(timeToFirstByte)}ms, load delay ${Math.round(resourceLoadDelay)}ms, load time ${Math.round(resourceLoadDuration)}ms, render delay ${Math.round(elementRenderDelay)}ms`
      ]
        .filter(Boolean)
        .join(' · ');
    }
  };
  webVitals.onLCP(report, { reportAllChanges: true });
  webVitals.onINP(report, { reportAllChanges: true });
  webVitals.onCLS(report, { reportAllChanges: true });
  // web-vitals has no long-task metric. Long Animation Frames also cover load-time work no interaction overlaps.
  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    window.__verifyVitals['Long task'] = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceLongAnimationFrameTiming[]) {
        // A frame stays open while render-blocking resources download, so duration counts idle waiting; blockingDuration only counts work past 50ms.
        const busy = entry.blockingDuration > 0 ? entry.blockingDuration + 50 : 0;
        if (busy > (window.__verifyVitals['Long task'] ?? 0)) {
          window.__verifyVitals['Long task'] = busy;
          window.__verifyVitals['Long task source'] = entry.scripts
            .toSorted((a, b) => b.duration - a.duration)
            .slice(0, 3)
            .map((script) => {
              const file = (script.sourceURL.split(/[?#]/)[0] ?? '').split('/').pop();
              return `${[file, script.invoker].filter(Boolean).join(' ← ')} ${Math.round(script.duration)}ms`;
            })
            .join(', ');
        }
      }
    }).observe({ type: 'long-animation-frame', buffered: true });
  }
  window.__verifyBenchmarkRun = () => ({ ...window.__verifyVitals, timings: window.__verifyTimings ?? {} });
  // Registered after web-vitals so it sees each Event Timing batch after web-vitals has queued it.
  let lastInput = -1;
  let lastEntry = -1;
  window.__verifyInput = () => {
    lastInput = performance.now();
  };
  const seen = (list: PerformanceObserverEntryList) => {
    for (const entry of list.getEntries() as PerformanceEventTiming[]) {
      if (entry.interactionId) {
        lastEntry = Math.max(lastEntry, entry.startTime);
      }
    }
  };
  new PerformanceObserver(seen).observe({ type: 'event', durationThreshold: 16, buffered: true });
  new PerformanceObserver(seen).observe({ type: 'first-input', buffered: true });
  // Event Timing entries arrive after the next paint. Interactions faster than 16ms never produce one, hence the cap.
  window.__verifyVitalsSettled = (capMs) =>
    new Promise<void>((resolve) => {
      const deadline = performance.now() + capMs;
      const poll = () => {
        if (lastInput >= 0 && lastEntry < lastInput && performance.now() < deadline) {
          setTimeout(poll, 16);
          return;
        }
        // Long Animation Frame and LCP entries are delivered only after the frame that ends the blocking work is presented.
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            setTimeout(() => {
              // web-vitals processes INP entries when idle, which headless Chromium rarely is; any visibilitychange flushes them.
              dispatchEvent(new Event('visibilitychange'));
              resolve();
            })
          )
        );
      };
      poll();
    });
};
