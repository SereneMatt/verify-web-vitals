import { expect, it } from '@effect/vitest';
import { summarizeTimings, summarizeVitals } from '../scripts/vitals.mjs';

it('a recording applies the long task budget even with one benchmark run', () => {
  const [longTask] = summarizeVitals([{ 'Long task': 210 }], { recordVideo: true, budgets: { 'Long task': 200 } });
  expect(longTask).toMatchObject({ status: 'measured', median: 210, pass: false });
  expect(longTask.text).toMatch(/210ms median .*❌/);
});

it('the LCP report names the element from the median benchmark run', () => {
  const [lcp] = summarizeVitals(
    [
      { LCP: 300, 'LCP source': '#slow' },
      { LCP: 150, 'LCP source': '#hero' },
      { LCP: 100, 'LCP source': '#fast' }
    ],
    { recordVideo: true, budgets: { LCP: 2500 } }
  );
  expect(lcp.text).toMatch(/150ms median .*#hero/);
  expect(lcp.text).not.toMatch(/#slow|#fast/);
});

it('a vital missing from any of several benchmark runs fails as unavailable', () => {
  const [inp] = summarizeVitals([{ INP: 40 }, {}, { INP: 60 }], { recordVideo: true, budgets: { INP: 200 } });
  expect(inp).toMatchObject({ status: 'unavailable', pass: false });
  expect(inp.text).toBe('INP unavailable in 1/3 runs ≤200ms ❌');
});

it('a timing that a benchmark run does not record fails as unavailable', () => {
  const [timing] = summarizeTimings([{ timings: { 'image ready': 42 } }, { timings: {} }]);
  expect(timing).toMatchObject({ status: 'unavailable', pass: false });
  expect(timing.text).toBe('image ready unavailable in 1/2 runs ❌');
});
