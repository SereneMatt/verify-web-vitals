#!/usr/bin/env node
// Playwright's bundled ffmpeg only encodes, so frames are read back by seeking the video in Chromium.
import path from 'node:path';
import { Console, Effect, FileSystem } from 'effect';
import { runCli } from './cli.mjs';
import { InvalidOptions } from './errors.mjs';
import { launchChromium, readExpression, skillDir } from './playwright.mjs';

const timeoutMs = 10_000;

type Seek = (data: string, at: string, timeoutMs: number) => Promise<{ width: number; height: number }>;

runCli(
  Effect.gen(function* () {
    const [video, seconds, out] = process.argv.slice(2);
    if (!video || seconds === undefined || !out) {
      return yield* new InvalidOptions({ message: 'Usage: node frame.mjs <video.webm> <seconds|end> <out.png>' });
    }
    const fs = yield* FileSystem.FileSystem;
    const base64 = Buffer.from(yield* fs.readFile(video).pipe(Effect.orDie)).toString('base64');
    const seekSource = yield* readExpression(path.join(skillDir, 'scripts', 'video-frame.js'));

    yield* Effect.scoped(
      Effect.gen(function* () {
        const browser = yield* launchChromium;
        yield* Effect.promise(async () => {
          const page = await browser.newPage();
          await page.setContent('<style>body{margin:0;background:#000}</style><video muted></video>');
          const seek = await page.evaluateHandle<Seek>(seekSource);
          const size = await page.evaluate(([seek, data, at, timeoutMs]) => seek(data, at, timeoutMs), [
            seek,
            base64,
            seconds,
            timeoutMs
          ] as const);
          await page.setViewportSize(size);
          await page.locator('video').screenshot({ path: out });
        });
      })
    );
    yield* Console.log(out);
    return 0;
  })
);
