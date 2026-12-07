import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const skillDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const bases = [skillDir, process.cwd()];
export const setupHint = `Install the dependencies in ${skillDir}.`;

export const readExpression = async (file) => (await readFile(file, 'utf8')).trim().replace(/;$/, '');

const loadPlaywright = () => {
  for (const base of bases) {
    const require = createRequire(path.join(base, 'index.js'));
    for (const name of ['playwright-core', 'playwright', '@playwright/test']) {
      try {
        const { chromium } = require(name);
        const cli = path.join(path.dirname(require.resolve(`${name}/package.json`)), 'cli.js');
        return { chromium, cli };
      } catch {}
    }
  }
  console.error(`Playwright not found. ${setupHint}`);
  process.exit(2);
};

const installChromium = (cli) => {
  console.error('Chromium for this Playwright version is missing; downloading it once…');
  const { status } = spawnSync(process.execPath, [cli, 'install', '--no-progress', 'chromium'], {
    stdio: ['ignore', 2, 2]
  });
  return status === 0;
};

const warmUp = async (chromium) => {
  const browser = await chromium.launch();
  await (await browser.newPage()).setContent('<p>warm-up</p>');
  await browser.close();
};

export const launchChromium = async () => {
  const { chromium, cli } = loadPlaywright();
  for (let installed = false; ; installed = true) {
    try {
      if (installed) {
        await warmUp(chromium);
      }
      return await chromium.launch();
    } catch (error) {
      if (installed || !error.message.includes("Executable doesn't exist") || !installChromium(cli)) {
        console.error(`Chromium did not launch: ${error.message.split('\n')[0]}`);
        process.exit(2);
      }
    }
  }
};
