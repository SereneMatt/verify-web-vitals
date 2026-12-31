import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import http from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';

const exec = promisify(execFile);
const page = (html) => 'data:text/html,' + encodeURIComponent(html);

const dryRun = async (dir, checks, extra = [], expectedExit = 0) => {
  const file = path.join(dir, 'checks.js');
  await writeFile(file, checks);
  const args = [
    'scripts/record.mjs',
    '--widths',
    '390',
    '--checks',
    file,
    '--runs',
    '1',
    '--no-video',
    '--inp-not-applicable',
    '--out',
    dir,
    ...extra
  ];
  const result = await exec(process.execPath, args).catch((error) => error);
  assert.equal(result.code ?? 0, expectedExit, result.stderr);
  return result.stdout;
};

const withDir = async (run) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'verify-web-vitals-cli-'));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

test('each check prints its measured detail next to its status', () =>
  withDir(async (dir) => {
    const stdout = await dryRun(
      dir,
      `(verify) => {
        verify.check('heading text', () => ({ pass: true, detail: 'reads Hello' }));
        verify.check('width', () => ({ pass: false, detail: '412px > 390px' }));
        return async () => { await verify.logSettled('settled', () => ({ pass: true, detail: '3 items' })); };
      }`,
      ['--url', page('<h1>Hello</h1>')],
      1
    );
    assert.match(stdout, /✅ heading text — reads Hello/);
    assert.match(stdout, /❌ width — 412px > 390px/);
    assert.match(stdout, /✅ settled — 3 items/);
  }));

test('--hide-consent hides consent dialogs in the evidence run and says so', () =>
  withDir(async (dir) => {
    const stdout = await dryRun(
      dir,
      `(verify) => {
        verify.check('dialogs', () => ({
          pass: true,
          detail: ['#onetrust-consent-sdk', '#CybotCookiebotDialog', '#didomi-host']
            .map((selector) => getComputedStyle(document.querySelector(selector)).display)
            .join(',')
        }));
        return async () => {};
      }`,
      [
        '--url',
        page(
          '<div id="onetrust-consent-sdk">a</div><div id="CybotCookiebotDialog">b</div><div id="didomi-host">c</div>'
        ),
        '--hide-consent'
      ]
    );
    assert.match(stdout, /dialogs — none,none,none/);
    assert.match(stdout, /consent dialogs hidden in the evidence run/);
  }));

test('verify.layoutShifts reports each shift with the elements that moved', () =>
  withDir(async (dir) => {
    const stdout = await dryRun(
      dir,
      `(verify) => {
        verify.check('shifts', () => {
          const shifts = verify.layoutShifts();
          const moved = shifts.flatMap((shift) => shift.sources.map((source) => source.selector));
          const total = shifts.reduce((sum, shift) => sum + shift.value, 0);
          return { pass: total > 0, detail: moved.join(' ') };
        });
        verify.check('above banner', () => ({ pass: true, detail: String(verify.layoutShifts(document.querySelector('#above')).length) }));
        return async () => { await verify.sleep(800); };
      }`,
      [
        '--url',
        page(`<p id="above">still</p><div id="banner"></div><p id="content" class="body copy">moves</p>
          <script>setTimeout(() => { document.getElementById('banner').style.height = '300px'; }, 300);</script>`)
      ]
    );
    assert.match(stdout, /✅ shifts — .*p#content\.body\.copy/);
    assert.match(stdout, /above banner — 0\n/);
  }));

test('a missing checks file exits 2 with usage instead of a stack trace', async () => {
  const error = await exec(process.execPath, [
    'scripts/record.mjs',
    '--url',
    page('<h1>Hello</h1>'),
    '--widths',
    '390',
    '--checks',
    'missing-checks.js'
  ]).catch((failure) => failure);
  assert.equal(error.code, 2);
  assert.match(error.stderr, /--checks missing-checks\.js not found\nUsage:/);
});

test('--json writes each width with its conditions, checks and vitals', () =>
  withDir(async (dir) => {
    const file = path.join(dir, 'report.json');
    await dryRun(
      dir,
      `(verify) => {
        verify.check('heading text', () => ({ pass: true, detail: 'reads Hello' }));
        verify.check('width', () => ({ pass: false, detail: '412px > 390px' }));
        return async () => {};
      }`,
      ['--url', page('<h1>Hello</h1>'), '--json', file, '--budget-cls', '0', '--runs', '2'],
      1
    );
    const report = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(report.pass, false);
    assert.match(report.recordedAt, /^\d{4}-\d\d-\d\dT/);
    const [row] = report.widths;
    assert.equal(row.width, 390);
    assert.match(row.conditions, /^2 benchmark runs \(cold cache\) · not throttled · headless Chromium /);
    assert.deepEqual(row.checks, [
      { name: 'heading text', pass: true, detail: 'reads Hello' },
      { name: 'width', pass: false, detail: '412px > 390px' }
    ]);
    assert.deepEqual(
      row.vitals.map(({ name, status }) => [name, status]),
      [
        ['LCP', 'measured'],
        ['INP', 'not-applicable'],
        ['CLS', 'measured'],
        ['Long task', 'measured']
      ]
    );
    const cls = row.vitals.find((vital) => vital.name === 'CLS');
    assert.deepEqual(cls, { name: 'CLS', status: 'measured', median: 0, worst: 0, budget: 0, pass: true });
  }));

test('verify.timing reports the median and worst of a journey duration across benchmark runs', () =>
  withDir(async (dir) => {
    const file = path.join(dir, 'report.json');
    const stdout = await dryRun(
      dir,
      `(verify) => {
        verify.check('heading', () => ({ pass: true }));
        return async () => { verify.timing('image ready', 42); };
      }`,
      ['--url', page('<h1>Hello</h1>'), '--json', file, '--runs', '2']
    );
    assert.match(stdout, /image ready 42ms median \/ 42ms worst/);
    const [row] = JSON.parse(await readFile(file, 'utf8')).widths;
    assert.deepEqual(row.timings, [{ name: 'image ready', status: 'measured', median: 42, worst: 42, pass: true }]);
  }));

test('a timing that a benchmark run does not record fails as unavailable', async () => {
  let requests = 0;
  const server = http.createServer((request, response) => {
    requests += 1;
    response.setHeader('content-type', 'text/html');
    response.end(`<h1 data-record="${requests === 1}">Hello</h1>`);
  });
  await new Promise((resolve) => server.listen(0, resolve));
  try {
    await withDir(async (dir) => {
      const stdout = await dryRun(
        dir,
        `(verify) => {
          verify.check('heading', () => ({ pass: true }));
          return async () => {
            if (document.querySelector('h1').dataset.record === 'true') {
              verify.timing('image ready', 42);
            }
          };
        }`,
        ['--url', `http://localhost:${server.address().port}/`, '--runs', '2']
      );
      assert.match(stdout, /image ready unavailable in 1\/2 runs ❌/);
    });
  } finally {
    server.close();
  }
});
