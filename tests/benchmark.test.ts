import { execFile } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from '@effect/vitest';
import { chromium, type Page } from 'playwright-core';
import { Effect } from 'effect';
import { readExpression } from '../src/playwright.mts';
import { summarizeVitals } from '../src/vitals.mts';

const exec = promisify(execFile);

const withRecorder = async (
  url: string,
  fn: (run: (...extra: string[]) => Promise<{ stdout: string }>) => Promise<void>
) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'verify-vitals-test-'));
  try {
    const checks = path.join(dir, 'checks.js');
    await writeFile(checks, "(verify) => { verify.check('content', () => ({pass: true})); }");
    const args = ['dist/record.mjs', '--url', url, '--widths', '390', '--checks', checks];
    args.push('--runs', '1', '--output-file', dir);
    await fn((...extra) => exec(process.execPath, [...args, ...extra]));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const withServer = async (handler: http.RequestListener, fn: (url: string) => Promise<void>) => {
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  try {
    await fn(`http://localhost:${(server.address() as AddressInfo).port}/`);
  } finally {
    server.close();
  }
};

const withOverlay = async (benchmark: unknown, inspect: (page: Page) => Promise<void>) => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.setContent('<body><h1>Page under test</h1></body>');
    const source = await Effect.runPromise(readExpression('dist/verify.js'));
    const setup = await page.evaluateHandle(source);
    await page.evaluate(
      ({ setup, benchmark }) => {
        (setup as (...args: unknown[]) => void)(() => {}, 'evidence', benchmark);
        (globalThis as unknown as { verify: { summary: (text: string) => void } }).verify.summary('Benchmark complete');
      },
      { setup, benchmark }
    );
    await inspect(page);
  } finally {
    await browser.close();
  }
};

it('benchmark rows render supplied results and fit mobile', async () => {
  const benchmark = {
    conditions: 'median · not throttled · headless Chromium · web-vitals',
    vitals: [
      { name: 'LCP', status: 'measured', median: 100, worst: 120, threshold: 50, pass: false },
      { name: 'INP', status: 'not-applicable', pass: true, text: 'INP Not applicable' },
      { name: 'CLS', status: 'unavailable', pass: false, text: 'CLS unavailable in 1/3 runs ≤0.1 ❌' }
    ]
  };
  await withOverlay(benchmark, async (page) => {
    expect(await page.locator('[data-metric="LCP"]').innerText()).toMatch(/100ms ❌/);
    expect(await page.locator('[data-metric="LCP"]').innerText()).toMatch(/threshold ≤50ms/);
    expect(await page.locator('[data-metric="INP"]').innerText()).toMatch(/Not applicable/);
    expect(await page.locator('[data-metric="CLS"]').innerText()).toMatch(/Unavailable ❌/);
    expect(await page.locator('body').innerText()).not.toMatch(/⏳/);
    for (const element of await page.locator('[data-metric], [data-summary]').all()) {
      const box = await element.boundingBox();
      expect(box).not.toBeNull();
      const { x, y, width, height } = box!;
      expect(x >= 0 && y >= 0 && x + width <= 390 && y + height < 900).toBe(true);
    }
  });
});

it('dry-run overlay labels measured and unavailable vitals without a pass or fail mark', async () => {
  const vitals = summarizeVitals([{ 'Long task': 210 }], {
    recordVideo: false,
    thresholds: { 'Long task': 200, INP: 200 }
  });
  await withOverlay({ vitals, conditions: 'dry run' }, async (page) => {
    const rows = await page.locator('[data-metric]').allInnerTexts();
    expect(rows[0]).toMatch(/210ms.*1 run · threshold ≤200ms/s);
    expect(rows[1]).toMatch(/Unavailable.*1 run · threshold ≤200ms/s);
    expect(rows.join('')).not.toMatch(/❌|✅/);
  });
});

it('one dry benchmark run reports vitals above the threshold and missing vitals without failing checks', () =>
  withRecorder('data:text/html,' + encodeURIComponent('<h1 id="title">Static fixture</h1>'), async (run) => {
    const { stdout } = await run('--threshold', 'lcp=0');
    expect(stdout).toMatch(/LCP \d+ms .*#title · TTFB \d+ms, load delay \d+ms, load time \d+ms, render delay \d+ms/);
    expect(stdout).toMatch(/INP Unavailable/);
    expect(stdout.match(/ · 1 run/g)).toHaveLength(4);
    expect(stdout).not.toMatch(/❌/);
  }));

it('a long main-thread task fails the default threshold', () =>
  withRecorder(
    'data:text/html,' +
      encodeURIComponent(
        '<h1>Blocking fixture</h1><script>const end = performance.now() + 300; while (performance.now() < end) {}</script>'
      ),
    async (run) => {
      const error = await run('--runs', '2', '--exclude', 'inp').then(
        () => expect.unreachable('a long task above the threshold exits 1'),
        (failure: { code: number; stdout: string }) => failure
      );
      expect(error.code).toBe(1);
      const [, measured] = error.stdout.match(/Long task (\d+)ms median .*≤200ms ❌/) ?? [];
      expect(Number(measured)).toBeGreaterThanOrEqual(300);
    }
  ));

it('a frame held open by a render-blocking stylesheet is not a long task', () =>
  withServer(
    (request, response) => {
      if (request.url === '/slow.css') {
        setTimeout(() => response.end('h1 { color: teal; }'), 800);
        return;
      }
      response.setHeader('content-type', 'text/html');
      response.end(
        '<script>document.title = "idle";</script><link rel="stylesheet" href="/slow.css"><h1>Idle fixture</h1>'
      );
    },
    (url) =>
      withRecorder(url, async (run) => {
        const { stdout } = await run('--exclude', 'inp');
        const [, measured] = stdout.match(/Long task (\d+)ms/) ?? [];
        expect(Number(measured)).toBeLessThan(200);
      })
  ));
