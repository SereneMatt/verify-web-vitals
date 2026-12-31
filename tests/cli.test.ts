import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from '@effect/vitest';

const exec = promisify(execFile);
const page = (html: string) => 'data:text/html,' + encodeURIComponent(html);

interface ExecResult {
  code?: number;
  stdout: string;
  stderr: string;
}

const record = (args: string[]): Promise<ExecResult> =>
  exec(process.execPath, ['scripts/record.mjs', ...args]).catch((error: ExecResult) => error);

const withDir = async (run: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'verify-web-vitals-cli-'));
  try {
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const dryRun = async (dir: string, checks: string, extra: string[] = [], expectedExit = 0) => {
  const file = path.join(dir, 'checks.js');
  await writeFile(file, checks);
  const result = await record([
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
  ]);
  expect(result.code ?? 0, result.stderr).toBe(expectedExit);
  return result.stdout;
};

it('each check prints its measured detail next to its status', () =>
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
    expect(stdout).toMatch(/✅ heading text — reads Hello/);
    expect(stdout).toMatch(/❌ width — 412px > 390px/);
    expect(stdout).toMatch(/✅ settled — 3 items/);
  }));

it('--hide-consent hides consent dialogs in the evidence run and says so', () =>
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
    expect(stdout).toMatch(/dialogs — none,none,none/);
    expect(stdout).toMatch(/consent dialogs hidden in the evidence run/);
  }));

it('verify.layoutShifts reports each shift with the elements that moved', () =>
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
    expect(stdout).toMatch(/✅ shifts — .*p#content\.body\.copy/);
    expect(stdout).toMatch(/above banner — 0\n/);
  }));

it('a missing checks file exits 2 with usage instead of a stack trace', async () => {
  const result = await record(['--url', page('<h1>Hello</h1>'), '--widths', '390', '--checks', 'missing-checks.js']);
  expect(result.code).toBe(2);
  expect(result.stderr).toMatch(/--checks missing-checks\.js not found\nUsage:/);
});

it('verify.timing reports the median and worst of a journey duration across benchmark runs', () =>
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
    expect(stdout).toMatch(/image ready 42ms median \/ 42ms worst/);
    const [row] = JSON.parse(await readFile(file, 'utf8')).widths;
    expect(row.timings).toEqual([{ name: 'image ready', status: 'measured', median: 42, worst: 42, pass: true }]);
  }));
