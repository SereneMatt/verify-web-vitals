#!/usr/bin/env node
import path from 'node:path';
import { Effect, FileSystem } from 'effect';
import { getBenchmarks, throttle } from './benchmark.mts';
import { runCli } from './cli.mts';
import { runVerification } from './user-flow.mts';
import { getOptions } from './options.mts';
import { launchChromium, readExpression, skillDir } from './playwright.mts';
import { printReport, writeReport } from './report.mts';
import { loadVitals } from './vitals.mts';

runCli(
  Effect.gen(function* () {
    const options = yield* getOptions(process.argv.slice(2));
    const verifySource = yield* readExpression(path.join(skillDir, 'dist', 'verify.js'));
    const checksSource = yield* readExpression(options.checks);
    const vitals = yield* loadVitals;

    const rows = yield* Effect.scoped(
      Effect.gen(function* () {
        const browser = yield* launchChromium;
        const { runs } = options;
        const conditions = [
          `${runs} benchmark ${runs === 1 ? 'run' : 'runs'} (cold cache)`,
          options.throttle
            ? `throttled: CPU ${throttle.cpu}×, ${throttle.latencyMs}ms latency, ${throttle.downloadKbps}/${throttle.uploadKbps} Kbps`
            : 'not throttled',
          `headless Chromium ${browser.version()}`,
          `web-vitals ${vitals.version}`,
          ...(options.headers ? [`headers ${Object.keys(options.headers).join(', ')}`] : [])
        ].join(' · ');

        const session = { browser, options, verifySource, checksSource, vitalsScript: vitals.script };
        const fs = yield* FileSystem.FileSystem;
        yield* fs.makeDirectory(options.outputDirectory, { recursive: true }).pipe(Effect.orDie);
        const benchmarks = yield* getBenchmarks(session, conditions);
        return yield* runVerification(session, benchmarks);
      })
    );

    if (options.json) {
      yield* writeReport(options.json, rows);
    }
    return (yield* printReport(rows)) ? 1 : 0;
  })
);
