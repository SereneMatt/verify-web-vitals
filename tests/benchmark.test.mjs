import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { summarizeVitals } from '../scripts/vitals.mjs';

const exec = promisify(execFile);

async function withRecorder(html, fn, url = 'data:text/html,' + encodeURIComponent(html)) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'verify-vitals-test-'));
  try {
    const checks = path.join(dir, 'checks.js');
    await writeFile(checks, "(verify) => { verify.check('content', () => ({pass: true})); }");
    const args = ['scripts/record.mjs', '--url', url];
    args.push('--widths', '390', '--checks', checks, '--runs', '1', '--no-video', '--out', dir);
    await fn((...extra) => exec(process.execPath, [...args, ...extra]));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function withOverlay(benchmark, inspect) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.setContent('<body><h1>Page under test</h1></body>');
    const source = (await readFile('scripts/verify.js', 'utf8')).trim().replace(/;$/, '');
    const setup = await page.evaluateHandle(source);
    await page.evaluate(
      ({ setup, benchmark }) => {
        setup(() => {}, 'evidence', benchmark);
        window.verify.summary('Benchmark complete');
      },
      { setup, benchmark }
    );
    await inspect(page);
  } finally {
    await browser.close();
  }
}

test('benchmark rows render supplied results and fit mobile', async () => {
  const benchmark = {
    conditions: 'median · not throttled · headless Chromium · web-vitals',
    vitals: [
      { name: 'LCP', status: 'measured', median: 100, worst: 120, budget: 50, pass: false },
      { name: 'INP', status: 'not-applicable', pass: true, text: 'INP Not applicable' },
      { name: 'CLS', status: 'unavailable', pass: false, text: 'CLS unavailable in 1/3 runs ≤0.1 ❌' }
    ]
  };
  await withOverlay(benchmark, async (page) => {
    assert.match(await page.locator('[data-metric="LCP"]').innerText(), /100ms ❌/);
    assert.match(await page.locator('[data-metric="INP"]').innerText(), /Not applicable/);
    assert.match(await page.locator('[data-metric="CLS"]').innerText(), /Unavailable ❌/);
    assert.doesNotMatch(await page.locator('body').innerText(), /⏳/);
    for (const element of await page.locator('[data-metric], [data-summary]').all()) {
      const box = await element.boundingBox();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height < 900);
    }
  });
});

test('dry-run overlay labels measured and unavailable vitals without verdicts', async () => {
  const vitals = summarizeVitals([{ 'Long task': 210 }], {
    recordVideo: false,
    budgets: { 'Long task': 200, INP: 200 }
  });
  await withOverlay({ vitals, conditions: 'dry run' }, async (page) => {
    const rows = await page.locator('[data-metric]').allInnerTexts();
    assert.match(rows[0], /210ms.*1 sample, indicative/s);
    assert.match(rows[1], /Unavailable.*1 sample, indicative/s);
    assert.doesNotMatch(rows.join(''), /❌|✅/);
  });
});

test('a recording enforces the long task budget even with one sample', async () => {
  const vitals = summarizeVitals([{ 'Long task': 210 }], { recordVideo: true, budgets: { 'Long task': 200 } });
  await withOverlay({ vitals, conditions: 'recording' }, async (page) => {
    assert.match(await page.locator('[data-metric]').innerText(), /210ms ❌/);
  });
});

test('the LCP report names the element from the median benchmark run', () => {
  const [lcp] = summarizeVitals(
    [
      { LCP: 300, 'LCP source': '#slow' },
      { LCP: 150, 'LCP source': '#hero' },
      { LCP: 100, 'LCP source': '#fast' }
    ],
    { recordVideo: true, budgets: { LCP: 2500 } }
  );
  assert.match(lcp.text, /150ms median .*#hero/);
  assert.doesNotMatch(lcp.text, /#slow|#fast/);
});

test('LCP identifies the hero image, its resource and all four timing phases', async () => {
  const server = http.createServer((request, response) => {
    if (request.url === '/hero.svg') {
      response.setHeader('content-type', 'image/svg+xml');
      response.end(
        '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><circle r="80" fill="blue"/></svg>'
      );
      return;
    }
    response.setHeader('content-type', 'text/html');
    response.end('<h1>Title</h1><picture><img id="hero" src="/hero.svg"></picture>');
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const url = `http://localhost:${server.address().port}`;
  try {
    await withRecorder(
      '',
      async (run) => {
        const { stdout } = await run('--inp-not-applicable');
        const line = stdout.split('\n').find((line) => line.includes('LCP '));
        assert.match(line, /LCP \d+ms .*#hero/);
        assert.ok(line.includes(`${url}/hero.svg`));
        assert.match(line, /TTFB \d+ms, load delay \d+ms, load time \d+ms, render delay \d+ms/);
      },
      url
    );
  } finally {
    server.close();
  }
});

test('one dry sample reports over-budget and missing vitals without failing checks', () =>
  withRecorder('<h1 id="title">Static fixture</h1>', async (run) => {
    const { stdout } = await run('--budget-lcp', '0');
    assert.match(stdout, /LCP \d+ms .*#title · TTFB/);
    assert.match(stdout, /INP Unavailable/);
    assert.equal(stdout.match(/1 sample, indicative/g)?.length, 4);
    assert.doesNotMatch(stdout, /❌/);
  }));

test('passive journeys fail when INP is missing across multiple runs', () =>
  withRecorder('<h1>Static fixture</h1>', async (run) => {
    await assert.rejects(run('--runs', '3'), (error) => {
      assert.equal(error.code, 1);
      assert.match(error.stdout, /INP unavailable/);
      return true;
    });
  }));

test('a long main-thread task fails the default budget and passes a custom one', () =>
  withRecorder(
    '<h1>Blocking fixture</h1><script>const end = performance.now() + 300; while (performance.now() < end) {}</script>',
    async (run) => {
      await assert.rejects(run('--runs', '3', '--inp-not-applicable'), (error) => {
        assert.equal(error.code, 1);
        const [, measured] = error.stdout.match(/Long task (\d+)ms median .*≤200ms ❌/);
        assert.ok(Number(measured) >= 300, `${measured}ms`);
        return true;
      });
      const relaxed = await run('--runs', '3', '--inp-not-applicable', '--budget-long-task', '1000');
      assert.match(relaxed.stdout, /INP Not applicable/);
      assert.match(relaxed.stdout, /Long task \d+ms median .*≤1000ms ✅ · .+ \d{3}ms/);
    }
  ));

test('a frame held open by a render-blocking stylesheet is not a long task', async () => {
  const server = http.createServer((request, response) => {
    if (request.url === '/slow.css') {
      setTimeout(() => response.end('h1 { color: teal; }'), 800);
      return;
    }
    response.setHeader('content-type', 'text/html');
    response.end(
      '<script>document.title = "idle";</script><link rel="stylesheet" href="/slow.css"><h1>Idle fixture</h1>'
    );
  });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    await withRecorder(
      '',
      async (run) => {
        const { stdout } = await run('--inp-not-applicable');
        const [, measured] = stdout.match(/Long task (\d+)ms/);
        assert.ok(Number(measured) < 200, `${measured}ms`);
      },
      `http://localhost:${server.address().port}/`
    );
  } finally {
    server.close();
  }
});
