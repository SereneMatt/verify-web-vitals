import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { Browser, BrowserContextOptions, BrowserType } from 'playwright-core';
import { ChromiumLaunchFailed, DependencyMissing, message } from './errors.mts';

export const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const bases = [skillDir, process.cwd()];
export const setupHint = `Install the dependencies in ${skillDir}.`;

export const readExpression = (file: string) =>
  Effect.promise(() => readFile(file, 'utf8')).pipe(
    // TypeScript 7 always emits a "use strict" prologue, which would make the compiled browser files a statement list.
    Effect.map((source) =>
      source
        .trim()
        .replace(/^"use strict";\s*/, '')
        .replace(/;$/, '')
    )
  );

interface Playwright {
  readonly chromium: BrowserType;
  readonly cli: string;
}

const loadPlaywright = Effect.suspend(() => {
  for (const base of bases) {
    const require = createRequire(path.join(base, 'index.js'));
    for (const name of ['playwright-core', 'playwright', '@playwright/test']) {
      try {
        const { chromium } = require(name) as { chromium: BrowserType };
        const cli = path.join(path.dirname(require.resolve(`${name}/package.json`)), 'cli.js');
        return Effect.succeed<Playwright>({ chromium, cli });
      } catch {}
    }
  }
  return Effect.fail(new DependencyMissing({ message: `Playwright not found. ${setupHint}` }));
});

const installChromium = (cli: string) => {
  console.error('Chromium for this Playwright version is missing; downloading it once…');
  const { status } = spawnSync(process.execPath, [cli, 'install', '--no-progress', 'chromium'], {
    stdio: ['ignore', 2, 2]
  });
  return status === 0;
};

const warmUp = async (chromium: BrowserType) => {
  const browser = await chromium.launch();
  await (await browser.newPage()).setContent('<p>warm-up</p>');
  await browser.close();
};

const launchOrInstall = async ({ chromium, cli }: Playwright): Promise<Browser> => {
  for (let installed = false; ; installed = true) {
    try {
      if (installed) {
        await warmUp(chromium);
      }
      return await chromium.launch();
    } catch (error) {
      const reason = message(error);
      if (installed || !reason.includes("Executable doesn't exist") || !installChromium(cli)) {
        throw new ChromiumLaunchFailed({ message: `Chromium did not launch: ${reason.split('\n')[0]}` });
      }
    }
  }
};

export const launchChromium = Effect.acquireRelease(
  loadPlaywright.pipe(
    Effect.flatMap((playwright) =>
      Effect.tryPromise({
        try: () => launchOrInstall(playwright),
        catch: (error) =>
          error instanceof ChromiumLaunchFailed
            ? error
            : new ChromiumLaunchFailed({ message: `Chromium did not launch: ${String(error)}` })
      })
    )
  ),
  (browser) => Effect.ignore(Effect.tryPromise(() => browser.close()))
);

export const newContext = (browser: Browser, options: BrowserContextOptions) =>
  Effect.acquireRelease(
    Effect.promise(() => browser.newContext(options)),
    (context) => Effect.ignore(Effect.tryPromise(() => context.close()))
  );
