import { expect, it } from '@effect/vitest';
import { summarizeTimings, summarizeVitals } from '../src/vitals.mts';

it('a recording applies the long task threshold even with one benchmark run', () => {
  const [longTask] = summarizeVitals([{ 'Long task': 210 }], { recordVideo: true, thresholds: { 'Long task': 200 } });
  expect(longTask).toMatchObject({ status: 'measured', median: 210, pass: false });
  expect(longTask?.text).toMatch(/210ms median .*❌/);
});

it('the LCP report names the element from the median benchmark run', () => {
  const [lcp] = summarizeVitals(
    [
      { LCP: 300, 'LCP source': '#slow' },
      { LCP: 150, 'LCP source': '#hero' },
      { LCP: 100, 'LCP source': '#fast' }
    ],
    { recordVideo: true, thresholds: { LCP: 2500 } }
  );
  expect(lcp?.text).toMatch(/150ms median .*#hero/);
  expect(lcp?.text).not.toMatch(/#slow|#fast/);
});

it('a vital missing from any of several benchmark runs fails as unavailable', () => {
  const [inp] = summarizeVitals([{ INP: 40 }, {}, { INP: 60 }], { recordVideo: true, thresholds: { INP: 200 } });
  expect(inp).toMatchObject({ status: 'unavailable', pass: false });
  expect(inp?.text).toBe('INP unavailable in 1/3 runs ≤200ms ❌');
});

it('a timing that a benchmark run does not record fails as unavailable', () => {
  const [timing] = summarizeTimings([{ timings: { 'image ready': 42 } }, { timings: {} }]);
  expect(timing).toMatchObject({ status: 'unavailable', pass: false });
  expect(timing?.text).toBe('image ready unavailable in 1/2 runs ❌');
});

it('one dry benchmark run shows each vital and its threshold without a pass or fail mark', () => {
  const [lcp, inp, cls] = summarizeVitals([{ LCP: 1840, 'LCP source': '#hero', CLS: 0.02 }], {
    recordVideo: false,
    thresholds: { LCP: 2500, INP: 200, CLS: 0.1 }
  });
  expect(lcp).toEqual({
    name: 'LCP',
    status: 'measured',
    value: '1840ms',
    detail: '1 run · threshold ≤2500ms',
    pass: null,
    text: 'LCP 1840ms · 1 run · threshold ≤2500ms · #hero'
  });
  expect(inp).toMatchObject({ status: 'unavailable', pass: null, text: 'INP Unavailable · 1 run · threshold ≤200ms' });
  expect(cls).toMatchObject({ status: 'measured', pass: null, text: 'CLS 0.020 · 1 run · threshold ≤0.1' });
});

it('one dry benchmark run marks an excluded INP as not applicable', () => {
  const [inp] = summarizeVitals([{}], { recordVideo: false, excluded: ['INP'], thresholds: { INP: 200 } });
  expect(inp).toMatchObject({ status: 'not-applicable', pass: null, text: 'INP Not applicable · 1 run' });
});

it('an excluded vital passes as not applicable whatever its benchmark runs measured', () => {
  const [lcp, cls] = summarizeVitals([{ LCP: 9000, CLS: 0.5 }, {}, { LCP: 9000, CLS: 0.5 }], {
    recordVideo: true,
    excluded: ['LCP'],
    thresholds: { LCP: 2500, CLS: 0.1 }
  });
  expect(lcp).toMatchObject({
    status: 'not-applicable',
    pass: true,
    text: 'LCP Not applicable — explicitly excluded for this journey'
  });
  expect(cls).toMatchObject({ status: 'unavailable', pass: false });
});
