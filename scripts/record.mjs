#!/usr/bin/env node
import path from 'node:path';
import { Effect, FileSystem } from 'effect';
import { benchmarkWidths, loadSavedBenchmarks, throttle } from './benchmark.mjs';
import { runCli } from './cli.mjs';
import { evidenceRuns } from './journey.mjs';
import { decodeOptions } from './options.mjs';
import { launchChromium, readExpression, skillDir } from './playwright.mjs';
import { printReport, writeReport } from './report.mjs';
import { loadVitals } from './vitals.mjs';
runCli(Effect.gen(function* () {
    const options = yield* decodeOptions(process.argv.slice(2));
    const verifySource = yield* readExpression(path.join(skillDir, 'scripts', 'verify.js'));
    const checksSource = yield* readExpression(options.checks);
    const vitals = yield* loadVitals;
    const rows = yield* Effect.scoped(Effect.gen(function* () {
        const browser = yield* launchChromium;
        const { runs } = options;
        const conditions = [
            `${runs} benchmark ${runs === 1 ? 'run' : 'runs'} (cold cache)`,
            options.throttle
                ? `throttled: CPU ${throttle.cpu}×, ${throttle.latencyMs}ms latency, ${throttle.downloadKbps}/${throttle.uploadKbps} Kbps`
                : 'not throttled',
            `headless Chromium ${browser.version()}`,
            `web-vitals ${vitals.version}`,
            ...(options.timezone ? [`timezone ${options.timezone}`] : []),
            ...(options.locale ? [`locale ${options.locale}`] : []),
            ...(options.headers ? [`headers ${Object.keys(options.headers).join(', ')}`] : [])
        ].join(' · ');
        const session = { browser, options, verifySource, checksSource, vitalsScript: vitals.script };
        const saved = yield* loadSavedBenchmarks(path.join(options.out, 'benchmark.json'));
        const fs = yield* FileSystem.FileSystem;
        yield* fs.makeDirectory(options.out, { recursive: true }).pipe(Effect.orDie);
        const benchmarks = yield* benchmarkWidths(session, conditions, saved);
        return yield* evidenceRuns(session, benchmarks);
    }));
    if (options.json) {
        yield* writeReport(options.json, rows);
    }
    return (yield* printReport(rows)) ? 1 : 0;
}));
